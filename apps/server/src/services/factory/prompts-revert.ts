/** Briefs about automatic reverts (§10.1, Merge): writing one, and the work's way back after it. */

/** An agent writes the revert when main moved or the repository requires a locally validated report. */
export function revertPrompt(opts: { sha: string; prNumber: number; title: string }): string {
  return [
    `CI on the default branch failed after pull request #${opts.prNumber} ("${opts.title}") was merged as ${opts.sha}.`,
    `Revert that commit in this worktree (\`git revert --no-edit ${opts.sha}\`), resolve conflicts conservatively, and run the relevant tests. Read this repository's PR template and verification rules before preparing the description.`,
    "If the target branch uses scripts/git/verificacao.mjs, include its complete verification report between the exact standalone markers <!-- verificacao:inicio --> and <!-- verificacao:fim -->. Record the real committed head SHA, diff impact, tests and durations, and any required but unavailable evidence. Validate the proposed body with node scripts/git/verificacao.mjs --body-file <file>. Never report PASS for tests or required QA you did not run; pending CI is not local evidence.",
    `Open a pull request titled \`Revert "${opts.title}"\` with \`create_pull_request\` only after the required checks and report preflight pass. Its description explains what it reverts and what actually ran. Do not open or update the PR when the repository contract cannot be satisfied; report why it is blocked and call \`finish\`. Do nothing else.`,
  ].join("\n");
}

/**
 * The revise round after a revert: the builder's merged PR broke CI on the default branch, the
 * revert merged and the branch is green again. The builder brings its change back on top of it
 * with the failure fixed, in a new PR (the old one is merged).
 */
export function revertedPrompt(opts: {
  branch: string;
  prNumber: number;
  mergeSha: string;
  /** Checks that failed on the merge commit; empty when GitHub didn't say. */
  failed: string[];
  revertPr: number | null;
  /** The revert's own merge commit on the default branch, when known. */
  revertSha: string | null;
}): string {
  const { branch, prNumber, mergeSha } = opts;
  const reverted = opts.revertPr ? ` in #${opts.revertPr}` : "";
  const failed = opts.failed.length > 0 ? opts.failed.join(", ") : "see the commit's checks";
  const restore = opts.revertSha
    ? `bring your change back with \`git revert --no-edit ${opts.revertSha}\` (it reverts the revert)`
    : `bring your change back (\`git cherry-pick ${mergeSha}\`)`;
  return [
    `**Revise (after a revert)**: your pull request #${prNumber} merged as ${mergeSha}, and CI on \`${branch}\` failed on that commit, so the factory reverted it${reverted}. \`${branch}\` is green again.`,
    `- Failed on ${mergeSha.slice(0, 7)}: ${failed}. Read the logs with \`gh run list --commit ${mergeSha}\` and \`gh run view <run id> --log-failed\`.`,
    "",
    `Start a new branch from the latest \`origin/${branch}\` (\`git fetch origin\`, then \`git switch -c <new branch> origin/${branch}\`), ${restore}, and fix what broke CI. Run the tests, commit, and open a new pull request with \`create_pull_request\` (#${prNumber} is merged, so it can't be reused), with a \`## Test results\` section and fresh test output attached with \`attach_evidence\`. Then call \`finish\`.`,
  ].join("\n");
}
