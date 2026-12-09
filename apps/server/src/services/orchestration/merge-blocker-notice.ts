import type { GithubPr, GithubPrDetails } from "@codeden/contracts";
import type { NoticeDraft } from "./notices";

type Candidate = GithubPr & Pick<Partial<GithubPrDetails>, "mergeState">;
export type MergeBlocker = "conflict" | "behind" | "review" | "ci";

/** Only classify structured GitHub status; never forward raw provider errors as instructions. */
export function mergeBlocker(pr: Candidate): MergeBlocker | null {
  if (pr.state !== "open" || !pr.headSha) return null;
  if (pr.mergeable === "conflicting" || pr.mergeState === "dirty") return "conflict";
  if (pr.mergeState === "behind") return "behind";
  if (pr.checks.state === "failure") return "ci";
  if (pr.reviewDecision === "review_required" || pr.reviewDecision === "changes_requested") {
    return "review";
  }
  return null;
}

const instructions: Record<MergeBlocker, string> = {
  conflict: "GitHub reports a merge conflict. Use the existing Factory item's integration flow.",
  behind: "The branch is behind its base. Use the existing Factory item's branch-update flow.",
  review:
    "GitHub requires review. Check the exact current head and the existing independent reviewer.",
  ci: "GitHub reports failed checks. Inspect the failing run and use the existing Factory item.",
};

export function mergeBlockerNotice(pr: Candidate, blocker: MergeBlocker): NoticeDraft {
  return {
    id: `pr.merge_blocked:${pr.projectId}:${pr.number}:${pr.headSha}:${blocker}`,
    type: "factory.update",
    target: "pm",
    projectId: pr.projectId,
    sessionId: pr.sessionId,
    title: `Merge blocked on PR #${pr.number}`,
    data: {
      event: "failed",
      itemIds: [],
      text: [
        `PR #${pr.number} (commit ${pr.headSha}).`,
        instructions[blocker],
        "If already assigned, wait. Keep the spend cap, current-head review, required checks, and manual merge rules. Leave budget, trust, or approval decisions for the user.",
      ].join(" "),
    },
  };
}
