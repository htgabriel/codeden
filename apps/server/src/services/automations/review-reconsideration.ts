import type { Octokit } from "@octokit/rest";
import { z } from "zod";

type Repo = { owner: string; repo: string };
type Prior = { id: number; state: string; submitted_at?: string; body?: string | null };
const actor = z.object({ login: z.string() });
const event = z.object({
  event: z.enum(["review_requested", "review_request_removed"]),
  id: z.number(),
  created_at: z.string(),
  requested_reviewer: actor,
  actor: actor.nullish(),
});
const comment = z.object({
  event: z.literal("commented"),
  user: actor,
  body: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
  id: z.number(),
});

export type Reconsideration = { previousId: number; requestId: number; context: string };

// Only read line ranges from the same GitHub repo and immutable head. No external URLs,
// arbitrary refs, local files or code execution. All content is untrusted model input.
async function excerpts(client: Octokit, repo: Repo, head: string, bodies: string[]) {
  const files = new Map<string, string[]>();
  const out = [];
  const prefix = `https://github.com/${repo.owner}/${repo.repo}/blob/${head}/`;
  for (const body of bodies) {
    for (const match of body.matchAll(
      /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/blob\/[a-f0-9]{40}\/([\w./-]+\.(?:mjs|js|tsx?|md|py|json))#L(\d+)(?:-L?(\d+))?/g,
    )) {
      const [, path, first, last] = match;
      if (
        !path ||
        !match[0].startsWith(prefix) ||
        path.split("/").some((s) => !s || s.startsWith("."))
      )
        continue;
      const start = Number(first),
        end = Number(last ?? first);
      if (start < 1 || end < start || end - start >= 60 || out.length >= 5)
        throw new Error("Invalid review evidence range");
      let lines = files.get(path);
      if (!lines) {
        const { data } = await client.rest.repos.getContent({ ...repo, path, ref: head });
        if (
          Array.isArray(data) ||
          data.type !== "file" ||
          data.encoding !== "base64" ||
          data.size > 256000
        )
          throw new Error("Unsupported review evidence");
        lines = Buffer.from(data.content, "base64").toString("utf8").split(/\r?\n/);
        files.set(path, lines);
      }
      if (end > lines.length) throw new Error("Missing cited review evidence");
      out.push({ path, start, end, source: lines.slice(start - 1, end).join("\n") });
    }
  }
  return out;
}

export async function reconsideration(
  client: Octokit,
  repo: Repo,
  number: number,
  head: string,
  login: string,
  author: string,
  prior: Prior,
): Promise<Reconsideration | undefined> {
  if (prior.state !== "CHANGES_REQUESTED" || !prior.submitted_at || !prior.id || !prior.body)
    return;
  const since = Date.parse(prior.submitted_at);
  const timeline = await client.paginate(client.rest.issues.listEventsForTimeline, {
    ...repo,
    issue_number: number,
    per_page: 100,
  });
  const latest = timeline
    .map((row) => event.safeParse(row).data)
    .filter((row) => row?.requested_reviewer.login.toLowerCase() === login)
    .at(-1);
  if (
    latest?.event !== "review_requested" ||
    !(Date.parse(latest.created_at) > since) ||
    latest.actor?.login.toLowerCase() !== author.toLowerCase()
  )
    return;
  const comments = timeline.flatMap((row) => {
    const c = comment.safeParse(row).data;
    return c && Date.parse(c.updated_at) > since
      ? [{ id: c.id, author: c.user.login, body: c.body, updated: c.updated_at }]
      : [];
  });
  const inline = (
    await client.paginate(client.rest.pulls.listReviewComments, {
      ...repo,
      pull_number: number,
      per_page: 100,
    })
  )
    .filter((c) => c.pull_request_review_id === prior.id || Date.parse(c.updated_at) > since)
    .map((c) => ({
      id: c.id,
      author: c.user?.login,
      path: c.path,
      line: c.line,
      body: c.body,
      updated: c.updated_at,
    }));
  if (
    ![...comments, ...inline].some(
      (c) => Date.parse(c.updated) > since && c.author?.toLowerCase() !== login && c.body.trim(),
    )
  )
    return;
  const sources = await excerpts(
    client,
    repo,
    head,
    [...comments, ...inline].map((c) => c.body),
  );
  const context = JSON.stringify({ previousReview: prior.body, comments, inline, sources });
  if (context.length > 20000) throw new Error("Reconsideration evidence exceeds review capacity");
  return { previousId: prior.id, requestId: latest.id, context };
}
