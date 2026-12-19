import type { FactoryItem, FactoryLoop, Project, Session } from "@codeden/contracts";
import { failedChecks } from "./checks";
import type { FactoryContext } from "./context";
import { failsOnlyWhatMainFails } from "./inherited-ci";
import { stopBeforeAgentTurn } from "./item-budget";
import { prDecidedOutside } from "./merge";
import { markStuck } from "./outcomes";
import { repairsMain } from "./overlap";
import { decidedPr, prGone } from "./pr-gone";
import { fixPrompt } from "./prompts";
import { repairSlot, trackedHead } from "./rebase";

const DISPATCH = "fix_dispatch";
const MAX_WAIT_MS = 5 * 60_000;

interface RepairDispatch {
  attempt: number;
  pr: number;
  head: string;
  builder: string;
  turns: number;
  conflictsWith: string | null;
  retried: boolean;
}

/** Keep a replay intent only for a CI failure pinned to a particular open PR head. */
export function ciRepairIntent(
  ctx: FactoryContext,
  item: FactoryItem,
  builder: Session,
  conflictsWith: string | null,
): Record<string, string> {
  const failed = failedChecks(item.checks);
  const head = trackedHead(item);
  if (
    !item.pr ||
    !head ||
    failed.length !== 1 ||
    failed[0]?.name !== "ci" ||
    (item.review && item.review.verdict !== "approve")
  )
    return {};
  const intent: RepairDispatch = {
    attempt: item.attempts + 1,
    pr: item.pr.number,
    head,
    builder: builder.id,
    turns: ctx.repo.turnCount(builder.id),
    conflictsWith,
    retried: false,
  };
  return { [DISPATCH]: JSON.stringify(intent) };
}

export function clearCiRepairIntent(ctx: FactoryContext, itemId: string): void {
  if (!ctx.store.item(itemId)?.nudges[DISPATCH]) return;
  ctx.store.updateItem(
    itemId,
    (i) => {
      const { [DISPATCH]: _sent, ...nudges } = i.nudges;
      return { ...i, nudges };
    },
    { touch: false },
  );
}

/** No generic retry of agent turns: one replay at most, on the same still-red PR head. */
export async function retryLostCiRepair(
  ctx: FactoryContext,
  project: Project,
  loop: FactoryLoop,
  item: FactoryItem,
  builder: Session,
): Promise<FactoryLoop | undefined> {
  const stored = item.nudges[DISPATCH];
  if (!stored) return undefined;
  const gone = decidedPr(ctx, item);
  if (gone) {
    prDecidedOutside(ctx, item, gone);
    clearCiRepairIntent(ctx, item.id);
    return loop;
  }
  const stuck = (reason: string) => {
    clearCiRepairIntent(ctx, item.id);
    return markStuck(
      ctx,
      loop,
      item,
      reason,
      "Check the existing PR and builder before retrying so the repair does not start twice.",
    );
  };
  const resume = () => {
    clearCiRepairIntent(ctx, item.id);
    ctx.store.updateItem(item.id, (i) => ({ ...i, stage: "verifying", note: null }));
    return loop;
  };
  let intent: RepairDispatch;
  try {
    intent = JSON.parse(stored) as RepairDispatch;
  } catch {
    return stuck("Could not read the saved CI repair dispatch");
  }
  if (
    !intent ||
    intent.attempt !== item.attempts ||
    intent.pr !== item.pr?.number ||
    intent.builder !== builder.id ||
    intent.head !== trackedHead(item) ||
    !Number.isInteger(intent.turns) ||
    intent.turns < 0 ||
    typeof intent.retried !== "boolean" ||
    (intent.conflictsWith !== null && typeof intent.conflictsWith !== "string")
  )
    return stuck("Could not verify the saved CI repair dispatch");
  if (ctx.sessions.hasPendingMessage(builder.id)) return loop;
  // A durable turn started, even if its timestamps equal the repair's. Do not resend.
  if (ctx.repo.turnCount(builder.id) > intent.turns) return resume();
  if (builder.status === "failed" || builder.status === "stopped")
    return stuck("The builder stopped before delivery of its CI repair could be confirmed");
  if (builder.status !== "idle") return loop;
  const pr = await ctx.github.prDetails(project.id, intent.pr).catch(() => null);
  if (!pr?.headSha) {
    const at = item.nudges[`fix_${intent.attempt}`];
    if (at && ctx.now().getTime() - Date.parse(at) < MAX_WAIT_MS) return loop;
    return stuck("Could not verify the existing PR head before retrying its CI repair");
  }
  if (pr.ref.state === "closed" || pr.ref.state === "merged") {
    prDecidedOutside(ctx, item, pr.ref);
    clearCiRepairIntent(ctx, item.id);
    return loop;
  }
  if (pr.ref.state !== "open" || pr.headSha !== intent.head || pr.checks !== "failure")
    return resume();
  if (intent.retried) return stuck("Could not confirm delivery of the CI repair after one retry");

  const main = repairsMain(item) ? null : await ctx.mainCi.view(ctx.github, project.id);
  if (main?.state === "red" && failsOnlyWhatMainFails(pr.failedChecks, main.head.failed))
    return resume();

  const stopped = await stopBeforeAgentTurn(ctx, project, loop, item);
  if (stopped) return stopped;
  // The GitHub read yielded: re-check ownership, the session and outbox before acting.
  const live = ctx.store.item(item.id);
  if (
    live?.stage !== "building" ||
    live.nudges[DISPATCH] !== stored ||
    live.builderSessionId !== builder.id ||
    live.pr?.number !== intent.pr
  )
    return loop;
  const current = ctx.repo.find(builder.id)?.session;
  if (current?.status !== "idle" || ctx.sessions.hasPendingMessage(builder.id)) return loop;
  if (ctx.repo.turnCount(builder.id) !== intent.turns) return resume();
  if (!repairSlot(ctx, project, item, current)) return loop;
  if (prGone(ctx, item)) {
    clearCiRepairIntent(ctx, item.id);
    return loop;
  }

  ctx.store.updateItem(item.id, (i) => ({
    ...i,
    nudges: { ...i.nudges, [DISPATCH]: JSON.stringify({ ...intent, retried: true }) },
  }));
  await ctx.sessions.message(
    builder.id,
    fixPrompt(item, failedChecks(item.checks), intent.conflictsWith),
  );
  clearCiRepairIntent(ctx, item.id);
  return loop;
}
