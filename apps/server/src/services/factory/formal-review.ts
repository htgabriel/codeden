import type { ReviewVerdict } from "@codeden/contracts";
import type { Octokit } from "@octokit/rest";

type Repo = { owner: string; repo: string };

export function formalReviewRepository(repo: Repo): boolean {
  const target = `${repo.owner}/${repo.repo}`.toLowerCase();
  return (process.env.CODEDEN_FORMAL_REVIEW_REPO ?? "")
    .split(",")
    .some((entry) => entry.trim().toLowerCase() === target);
}

/** The caller has already pinned the internal verdict to this exact commit. */
export async function submitFormalReview(
  client: Octokit,
  repo: Repo,
  number: number,
  sha: string,
  verdict: ReviewVerdict,
): Promise<void> {
  const reviewer = process.env.CODEDEN_FORMAL_REVIEW_LOGIN?.trim().toLowerCase();
  if (!reviewer) throw new Error("Configure the expected GitHub reviewer login");
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("Missing exact reviewed GitHub commit");
  const login = (await client.rest.users.getAuthenticated()).data.login.toLowerCase();
  if (login !== reviewer)
    throw new Error("The review credential belongs to a different GitHub account");

  const params = { ...repo, pull_number: number };
  const pr = (await client.rest.pulls.get(params)).data;
  if (pr.state !== "open" || pr.draft || pr.head.sha !== sha)
    throw new Error("GitHub pull request moved or is not open for review");
  if (pr.user?.login.toLowerCase() === login)
    throw new Error("The reviewer must be different from the pull request author");

  const event = verdict.verdict === "approve" ? "APPROVE" : "REQUEST_CHANGES";
  const state = event === "APPROVE" ? "APPROVED" : "CHANGES_REQUESTED";
  // Re-read after a network failure or restart before sending anything again.
  const reviews = await client.paginate(client.rest.pulls.listReviews, {
    ...params,
    per_page: 100,
  });
  const last = reviews
    .filter(
      (r) =>
        r.user?.login.toLowerCase() === login &&
        r.commit_id === sha &&
        ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(r.state),
    )
    .at(-1);
  if (last?.state === state) return;
  if (last?.state === "DISMISSED" || (last && event === "APPROVE"))
    throw new Error("An existing review on this commit needs a human decision");

  const created = (
    await client.rest.pulls.createReview({
      ...params,
      commit_id: sha,
      event,
      body: verdict.summary,
      comments: verdict.inlineComments,
    })
  ).data;
  if (
    created.user?.login.toLowerCase() !== login ||
    created.commit_id !== sha ||
    created.state !== state
  )
    throw new Error("GitHub did not confirm the expected review");
}
