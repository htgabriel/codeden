import { type FactoryItem, isActiveSession, type Project } from "@codeden/contracts";
import { eq } from "drizzle-orm";
import { notices } from "../../db/schema-orchestration";
import { findRoleSession } from "../orchestration/role-queries";
import { type FactoryContext, factoryNotice, raiseInbox } from "./context";
import { budgetExceeded, hasBudget, localDay } from "./policy";
import { providerFailure } from "./provider-failure";

type Epic = NonNullable<FactoryItem["epic"]>;
const interval = 30 * 60_000;
const deadline = 4 * interval;

// A delivery is not a plan. Only factory_epic can discharge this responsibility.
export function diagnose(
  ctx: FactoryContext,
  project: Project,
  prior: { noticeId?: string } | undefined,
) {
  const now = ctx.now();
  const pm = findRoleSession(ctx.db, "pm", project.id);
  const delivery = prior?.noticeId
    ? ctx.db.select().from(notices).where(eq(notices.id, prior.noticeId)).get()
    : undefined;
  const receipt = delivery?.deliveredAt ? "delivered" : delivery ? "queued" : "unconfirmed";
  const limits = project.factoryLimits;
  // Include role usage in the retry check even when the factory ledger only counts builders.
  const over =
    !hasBudget(limits) || budgetExceeded(ctx.usage.spendSince(localDay(now), project.id), limits);
  if (over)
    return {
      reason: "project budget unavailable or exhausted",
      wait: true,
      terminal: true,
      receipt,
    };
  if (!pm) return { reason: "no current PM session", receipt };
  const human = ctx.inbox
    .list({ sessionId: pm.id })
    .find((i) => i.kind === "approval" || i.kind === "question");
  if (human) return { reason: "waiting for a human decision", human, wait: true, receipt };
  if (isActiveSession(pm)) return { reason: "PM still processing", wait: true, receipt };
  const failure = providerFailure(ctx.repo, ctx.inbox, pm);
  const resets = (ctx.usage.rateLimitWindows?.() ?? [])
    .filter((w) => w.provider === pm.provider && w.status === "limited" && w.resetsAt)
    .flatMap((w) => w.resetsAt ?? []);
  if (failure?.until) resets.push(failure.until);
  const reset = resets
    .filter((at) => Date.parse(at) > now.getTime())
    .sort()
    .at(-1);
  if (reset) return { reason: `provider limit until ${reset}`, wait: true, receipt };
  if (failure && !failure.until) return { reason: failure.reason, wait: true, receipt };
  const id = ctx.repo.rootTurnIds(pm).at(-1);
  const turn = id ? ctx.repo.turn(pm.id, id) : null;
  const tool = ctx.repo.rootItems(pm, ["tool_call"], 1).at(-1);
  const reason =
    turn?.error?.kind === "transient"
      ? "temporary provider failure"
      : tool?.status === "failed"
        ? "last PM tool failed"
        : pm.status === "idle"
          ? "no checklist progress"
          : `PM session ${pm.status}`;
  return { reason, receipt };
}

export function requestPlan(
  ctx: FactoryContext,
  project: Project,
  item: FactoryItem,
  base: Epic,
  prior: Epic | undefined,
  instructions: string,
) {
  const now = ctx.now();
  const stamp = now.toISOString();
  const startedAt = prior?.startedAt ?? prior?.requestedAt ?? stamp;
  const age = now.getTime() - Date.parse(startedAt);
  const since = prior ? now.getTime() - Date.parse(prior.requestedAt) : Infinity;
  if (prior?.escalatedAt || (since < interval && age < deadline && prior?.attempts)) return;
  const id = `factory-epic-${item.id}`;
  const n = item.issue?.number;
  const status = diagnose(ctx, project, prior);
  const attempts = prior?.attempts ?? 0;
  const diagnosis = `${status.reason} (${status.receipt})`;
  const save = (epic: Epic, note: string) => {
    ctx.store.updateItem(
      item.id,
      (i) => ({ ...i, stage: epic.partial ? "merged" : "candidate", epic, note }),
      { actor: "factory", origin: "epic reconciliation" },
    );
  };
  if (status.human && age < deadline) {
    const note = `PM waiting for decision ${status.human.id}`;
    if (item.note !== note || !prior)
      save({ ...base, startedAt, attempts, requestedAt: prior?.requestedAt ?? stamp }, note);
    return;
  }
  if (status.terminal || age >= deadline || attempts >= 2) {
    const title = `PM escalation for epic #${n}`;
    const body =
      `PM responsible for #${n} after ${attempts} requests: ${diagnosis}` +
      ". Check the PM session and resume the outstanding step: " +
      base.request +
      ". Preserve holds and check existing issues before creating work.";
    raiseInbox(ctx, {
      id,
      projectId: project.id,
      kind: "run_failed",
      notify: "needs_you",
      priority: "high",
      issue: item.issue,
      title,
      body,
    });
    factoryNotice(ctx, {
      wake: !status.terminal,
      id: `escalate-${id}-${startedAt}`,
      target: "orchestrator",
      projectId: project.id,
      event: "escalated",
      title,
      text: body,
      itemIds: [item.id],
    });
    save({ ...base, startedAt, attempts, escalatedAt: stamp }, body);
    return;
  }
  if (status.wait) {
    const note = `PM deferred: ${diagnosis}`;
    if (!prior || item.note !== note)
      save({ ...base, startedAt, attempts, requestedAt: prior?.requestedAt ?? stamp }, note);
    return;
  }
  const noticeId = `${id}-${now.getTime()}`;
  const note = `Epic #${n}: PM to ${base.request}`;
  const context = base.partial
    ? `Reconcile ${item.pr?.state === "merged" ? `merged PR #${item.pr.number}` : "merged work"} against original issue #${n}` +
      ". Check remaining acceptance criteria and recorded splits. If no work remains and the checklist is empty, submit the integrated QA report on current green main via factory_epic instead of inventing a child. "
    : "";
  const text = `${note}\n${context}Existing checklist: ${base.children.join(", ")}. ${instructions}`;
  save({ ...base, startedAt, noticeId, attempts: attempts + 1 }, `${note} (${diagnosis})`);
  factoryNotice(ctx, {
    id: noticeId,
    projectId: project.id,
    target: "pm",
    event: "triage_needed",
    title: note,
    text,
    itemIds: [item.id],
  });
}
