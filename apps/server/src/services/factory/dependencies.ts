import type { FactoryItem, Project } from "@codeden/contracts";
import type { FactoryContext } from "./context";
import { issueHeld } from "./hold";
import { overItemBudget } from "./item-budget";
import { linkedStop, parkRestart, recoveryAllowed } from "./operational-stop";
import { unlinkedBuilderPr } from "./spec-early-pr";
import { dependencyStop } from "./stops";

// Only explicit, local declarations. FutJá uses a second sentence after an epic link.
export function parseDependencies(body: string): number[] {
  const refs = new Set<number>();
  const declaration =
    /(?:^|[.!?][ \t]+)[ \t]*(?:[-*][ \t]+)?(?:depends on|depende de)\b[ \t]*:?[ \t]*([^.!?\r\n]*)/gim;
  for (const line of body.matchAll(declaration)) {
    const value = line[1]?.trim() ?? "";
    if (!/^[#\d]/.test(value) && !value.includes("#")) continue;
    // Reject a partially parsed list as a whole. Zero is invalid and never persisted.
    if (!/^#\d+(?:\s*(?:,|and|e)\s*#\d+)*(?:\s+integrado e validado)?$/i.test(value)) return [0];
    for (const n of value.match(/\d+/g) ?? []) refs.add(Number(n));
  }
  return [...refs];
}

export function invalidDependencies(deps: number[]) {
  return deps.length > 12 || deps.some((n) => !Number.isSafeInteger(n) || n < 1);
}

/** Re-read declarations on queued issues, including those parked before this upgrade.
 * Never infer completion from GitHub's closed flag. */
export function reconcileDependencies(ctx: FactoryContext, project: Project) {
  for (const item of ctx.store.items(project.id, ["candidate", "backlog", "failed"])) {
    if (item.source !== "issue" || !item.issue || item.trust === "untrusted") continue;
    const issue = ctx.github.issue(project.id, item.issue.number);
    if (issue?.state !== "open") continue;
    const deps = parseDependencies(issue.body ?? "");
    if (invalidDependencies(deps)) continue;
    if (
      item.stage === "failed" &&
      item.operationalRelease &&
      item.stop?.at === item.operationalRelease.stop.at
    ) {
      if (
        issueHeld(issue) ||
        !linkedStop(ctx, item, item.operationalRelease.hold) ||
        !recoveryAllowed(ctx, project, item)
      )
        continue;
      parkRestart(ctx, item);
    } else if (item.stage === "failed") {
      if (
        !dependencyStop(item) ||
        issueHeld(issue) ||
        item.pr ||
        unlinkedBuilderPr(ctx, item) ||
        overItemBudget(ctx, project, item) ||
        !deps.includes(parseDependencies(item.stop?.reason ?? "")[0] ?? 0)
      )
        continue;
      ctx.store.updateItem(item.id, (i) => ({
        ...i,
        stage: i.type ? "backlog" : "candidate",
        stop: null,
        reason: null,
        failureKind: null,
        finishedAt: null,
        builderSessionId: null,
        builderProvider: null,
        reviewerSessionId: null,
        reviewerProvider: null,
        review: null,
        agentReview: null,
        checks: [],
        investigation: null,
        specApproval: null,
        sessionsArchivedAt: null,
      }));
    }
    if (deps.join() !== (item.dependsOn ?? []).join())
      ctx.store.updateItem(item.id, (i) => ({ ...i, dependsOn: deps }));
  }
}

export function dependencyProblem(
  ctx: FactoryContext,
  item: FactoryItem,
  index: Map<number, FactoryItem>,
): string | null {
  if (item.source === "issue" && item.issue) {
    const issue = ctx.github.issue(item.projectId, item.issue.number);
    if (issue && invalidDependencies(parseDependencies(issue.body ?? "")))
      return "invalid dependency list (use up to 12 positive issue numbers)";
  }
  const seen = new Set<number>();
  const visit = (n: number, path: Set<number>): string | null => {
    if (path.has(n)) return `dependency cycle at #${n}`;
    if (seen.has(n)) return null;
    seen.add(n);
    const prior = index.get(n);
    if (!prior) {
      const ref = ctx.github.issue(item.projectId, n);
      if (!ref) return `unknown issue #${n}`;
      if (ref.state === "closed") return `closed issue #${n} without a verified merge`;
      return null;
    }
    if (prior.stage === "merged") return null;
    path.add(n);
    for (const dep of prior.dependsOn ?? []) {
      const problem = visit(dep, path);
      if (problem) return problem;
    }
    path.delete(n);
    return null;
  };
  for (const n of item.dependsOn ?? []) {
    const problem = visit(n, new Set());
    if (problem) return problem;
  }
  return null;
}
