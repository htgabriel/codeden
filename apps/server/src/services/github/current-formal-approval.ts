import type { GithubClient } from "./client";

type Repo = { owner: string; repo: string };
interface RecordedReview {
  user?: { login: string } | null;
  commit_id?: string | null;
  state?: string;
}

export function latestFormalApproval(
  reviews: RecordedReview[],
  reviewer: string,
  head: string,
): boolean {
  const latest = reviews
    .filter(
      (review) =>
        review.user?.login.toLowerCase() === reviewer &&
        review.commit_id === head &&
        ["APPROVED", "CHANGES_REQUESTED", "DISMISSED"].includes(review.state ?? ""),
    )
    .at(-1);
  return latest?.state === "APPROVED";
}

export async function readFormalApprovalBlocker(
  client: GithubClient,
  repo: Repo,
  number: number,
  head: string,
): Promise<string | null> {
  const reviewer = process.env.CODEDEN_FORMAL_REVIEW_LOGIN?.trim().toLowerCase();
  if (!reviewer) return "Could not verify the configured GitHub reviewer";
  return client.run(async (gh) => {
    const params = { ...repo, pull_number: number };
    const { data: pr } = await gh.rest.pulls.get(params);
    if (
      pr.state !== "open" ||
      pr.draft ||
      pr.head.sha !== head ||
      !pr.user?.login ||
      pr.user.login.toLowerCase() === reviewer
    ) {
      return "Could not verify independent GitHub approval on the current PR head";
    }
    const reviews = await gh.paginate(gh.rest.pulls.listReviews, { ...params, per_page: 100 });
    return latestFormalApproval(reviews, reviewer, head)
      ? null
      : `No formal GitHub approval for the exact head ${head.slice(0, 7)}`;
  });
}
