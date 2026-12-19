import type { GithubPrDetails } from "@codeden/contracts";

export function prMergeBlocker(pr: GithubPrDetails | undefined) {
  if (!pr) return "checkingMerge";
  if (pr.state !== "open") return "prNotOpen";
  if (pr.mergeable === "conflicting" || pr.mergeState === "dirty") return "fixConflicts";
  if (pr.reviewDecision === "changes_requested") return "fixReview";
  if (pr.reviewDecision === "review_required") return "awaitReview";
  if (pr.checks.state === "failure" || pr.mergeState === "unstable") return "fixChecks";
  if (pr.checks.state === "pending") return "awaitChecks";
  if (pr.mergeState === "behind") return "updateBase";
  if (pr.unresolvedReviewThreads === null) return "reviewThreadsUnavailable";
  if (pr.unresolvedReviewThreads?.length) return "openReviewThreads";
  if (pr.formalMergeBlocker || pr.mergeState === "blocked") return "repoRules";
  if (!pr.headSha || (pr.mergeState !== "clean" && pr.mergeState !== "has_hooks"))
    return "checkingMerge";
  return null;
}
