import type { GithubClient } from "./client";

type Repo = { owner: string; repo: string };
export interface ReviewThread {
  path: string;
  line: number | null;
  url: string | null;
}

interface ThreadPage {
  repository: {
    pullRequest: {
      headRefOid: string;
      reviewThreads: {
        nodes: Array<{
          isResolved: boolean;
          path: string;
          line: number | null;
          comments: { nodes: Array<{ url: string }> };
        } | null>;
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
      };
    } | null;
  } | null;
}

const reviewThreadsQuery = `query ReviewThreads($owner: String!, $repo: String!, $number: Int!, $cursor: String) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      headRefOid
      reviewThreads(first: 100, after: $cursor) {
        nodes {
          isResolved
          path
          line
          comments(first: 1) { nodes { url } }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}`;

export function commentLink(value: string | undefined, repo: Repo, number: number): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.origin === "https://github.com" &&
      !url.username &&
      !url.password &&
      !url.search &&
      url.pathname.toLowerCase() === `/${repo.owner}/${repo.repo}/pull/${number}`.toLowerCase() &&
      /^#discussion_r\d+$/.test(url.hash)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** Fresh across all pages. A partial read or a moved head must never count as clear. */
export async function readReviewThreads(
  client: Pick<GithubClient, "graphql">,
  repo: Repo,
  number: number,
  expectedHead: string,
): Promise<ReviewThread[]> {
  const threads: ReviewThread[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < 100; page += 1) {
    const data: ThreadPage = await client.graphql<ThreadPage>(reviewThreadsQuery, {
      ...repo,
      number,
      cursor,
    });
    const pr = data.repository?.pullRequest;
    if (pr?.headRefOid !== expectedHead)
      throw new Error("Could not verify the pull request head for review conversations");
    const { nodes, pageInfo } = pr.reviewThreads;
    if (!Array.isArray(nodes) || typeof pageInfo?.hasNextPage !== "boolean")
      throw new Error("Incomplete GitHub review conversations");
    for (const node of nodes) {
      if (!node || typeof node.isResolved !== "boolean" || typeof node.path !== "string")
        throw new Error("Incomplete GitHub review conversation");
      if (node.isResolved) continue;
      threads.push({
        path: node.path,
        line: node.line !== null && node.line > 0 && Number.isInteger(node.line) ? node.line : null,
        url: commentLink(node.comments?.nodes?.[0]?.url, repo, number),
      });
    }
    if (!pageInfo.hasNextPage) return threads;
    const next = pageInfo.endCursor;
    if (!next || seen.has(next)) throw new Error("Incomplete GitHub review conversation pages");
    seen.add(next);
    cursor = next;
  }
  throw new Error("Too many GitHub review conversation pages to verify");
}

export function reviewThreadBlocker(threads: ReviewThread[] | null | undefined): string | null {
  if (!threads) return "Could not verify GitHub review conversations; waiting to recheck";
  const first = threads[0];
  if (!first) return null;
  const path = first.path.replace(/[\r\n\t]/g, " ").slice(0, 180);
  const location = `${path}${first.line === null ? "" : `:${first.line}`}`;
  return `Waiting for ${threads.length} unresolved GitHub review conversation(s): ${location}${first.url ? ` (${first.url})` : ""}`;
}
