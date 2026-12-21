import type { Project } from "@codeden/contracts";
import {
  FACTORY_HOLD_LABEL,
  type FactoryHeldIssue,
  type FactoryHold,
  type FactoryHoldBy,
  type FactoryHoldRequest,
  type FactoryHoldResult,
  type FactoryItem,
  type FactoryLoop,
  type FactoryReleaseRequest,
  type GithubIssue,
  isFactoryMode,
} from "@codeden/contracts";
import { conflict, errorMessage, notFound } from "../errors";
import { type FactoryContext, factoryNotice, raiseInbox } from "./context";
import { diagnose } from "./epic-recovery";
import {
  type ConfirmedInterruption,
  linkedStop,
  parkRestart,
  recoveryAllowed,
} from "./operational-stop";
import { dependencyStop } from "./stops";
import { ACTIVE_STAGES, WAITING_STAGES } from "./store";

/**
 * Held work (§10.1): the `factory:hold` label (`FACTORY_HOLD_LABEL`) keeps an issue out of the
 * loop. Intake never takes a held issue in, an item of it still waiting in the queue is parked
 * (never classified or started), and work already under way carries on. Removing the label, on
 * GitHub or with `factory_release_issue`, releases it on the next tick. The label is the hold;
 * the loop only keeps why (`FactoryLoop.holds`), for the factory view.
 */

/** Whether a synced issue is held: open, with the hold label. */
export function issueHeld(issue: GithubIssue | null | undefined): boolean {
  return issue?.state === "open" && issue.labels.includes(FACTORY_HOLD_LABEL);
}

/**
 * Whether an item's issue is held, which parks the item while it waits in the queue. Never an
 * automatic revert: it carries the reverted item's issue, and the default branch is red until it
 * lands.
 */
export function itemHeld(ctx: FactoryContext, item: FactoryItem): boolean {
  if (!item.issue || item.source === "revert") return false;
  return issueHeld(ctx.github.issue(item.projectId, item.issue.number));
}

/** The loop without the records of issues no longer held (label removed, issue closed). */
export function settleHolds(
  ctx: FactoryContext,
  projectId: string,
  loop: FactoryLoop,
): FactoryLoop {
  const holds = loop.holds.filter((h) => issueHeld(ctx.github.issue(projectId, h.issueNumber)));
  return holds.length === loop.holds.length ? loop : { ...loop, holds };
}

/**
 * The issues the loop skips for their hold, oldest first, for the factory view: an issue whose
 * item waits in the queue (parked), and every other labelled issue that has no item — including
 * one intake would never take in on its own (opened before the factory was switched on), since
 * `intake.ts` refuses every labelled issue and hiding it would hide work the loop is refusing.
 * `items` are the project's items, newest first; an issue whose work is under way or done isn't
 * listed. Each entry says what holds it: a record CodeDen made (`recorded`) or the label alone,
 * put on the issue by hand on GitHub (`label`).
 */
export function heldIssues(
  ctx: FactoryContext,
  projectId: string,
  loop: FactoryLoop,
  items: FactoryItem[],
): FactoryHeldIssue[] {
  const byIssue = new Map<number, FactoryItem>();
  for (const i of items) {
    if (i.issue && i.source !== "revert" && !byIssue.has(i.issue.number)) {
      byIssue.set(i.issue.number, i);
    }
  }
  const records = new Map(loop.holds.map((h) => [h.issueNumber, h]));
  return ctx.github
    .openIssues(projectId)
    .filter(issueHeld)
    .sort((a, b) => a.number - b.number)
    .flatMap((issue) => {
      const item = byIssue.get(issue.number);
      const hold = records.get(issue.number);
      // Held work under way or done is listed with the rest of it, not here.
      if (item && !WAITING_STAGES.includes(item.stage)) return [];
      return [
        {
          issue: { number: issue.number, url: issue.url, title: issue.title },
          itemId: item?.id ?? null,
          kind: hold ? ("recorded" as const) : ("label" as const),
          reason: hold?.reason ?? null,
          by: hold?.by ?? null,
          since: hold?.at ?? null,
        },
      ];
    });
}

/**
 * `factory_hold_issue`: put the hold label on an open issue and record why. Holding it again
 * replaces the reason. Work already under way isn't stopped: the answer says how to stop it.
 */
export async function holdIssue(
  ctx: FactoryContext,
  projectId: string,
  req: FactoryHoldRequest,
  by: FactoryHoldBy,
): Promise<FactoryHoldResult> {
  const issue = knownIssue(ctx, projectId, req.issueNumber);
  if (issue.state !== "open") {
    throw conflict(`Issue #${issue.number} is closed: there is nothing to hold`, "issue_closed");
  }
  if (
    by === "pm" &&
    issueHeld(issue) &&
    !ctx.store
      .loopOrNew(projectId, ctx.now())
      .holds.some((h) => h.issueNumber === issue.number && h.by === "pm")
  )
    throw conflict("Only a person can replace this hold", "human_hold");
  if (!issueHeld(issue)) await ctx.github.labelIssue(projectId, issue.number, [FACTORY_HOLD_LABEL]);
  const previous = issueHeld(issue)
    ? ctx.store
        .loopOrNew(projectId, ctx.now())
        .holds.find((h) => h.issueNumber === issue.number && h.by === "pm")
    : undefined;
  if (
    previous &&
    itemOf(ctx, projectId, issue.number)?.stop &&
    (previous.reason !== req.reason || previous.condition !== req.condition)
  )
    throw conflict("Cannot replace the cause of a stopped hold", "human_hold");
  const record: FactoryHold = {
    ...(by === "pm"
      ? {
          condition: req.condition ?? previous?.condition,
          review: previous?.review ?? schedule(ctx.now()),
        }
      : {}),
    issueNumber: issue.number,
    reason: req.reason ?? null,
    by,
    at: by === "pm" && previous ? previous.at : ctx.now().toISOString(),
  };
  const loop = ctx.store.loopOrNew(projectId, ctx.now());
  const others = loop.holds.filter((h) => h.issueNumber !== issue.number);
  ctx.store.saveLoop(
    { ...loop, holds: [...others, record] },
    { actor: by, origin: "hold", reason: req.reason ?? "hold", issue: issue.number },
  );
  if (req.reason) {
    await comment(
      ctx,
      projectId,
      issue.number,
      `held out of the factory loop by ${byWhom(by)}`,
      req.reason,
    );
  }
  const item = itemOf(ctx, projectId, issue.number);
  return {
    issueNumber: issue.number,
    held: true,
    ...(record.by === "pm" && record.condition && item?.stage === "building"
      ? { operationalHoldAt: record.at }
      : {}),
    itemId: item?.id ?? null,
    stage: item?.stage ?? null,
    message: heldMessage(issue.number, item),
  };
}

/**
 * `factory_release_issue`: take the hold label off and drop the record. The loop picks the issue
 * up on its next tick: intake takes it in, or its parked item goes on from the queue. An issue
 * that wasn't held is answered as such, never refused.
 */
export async function releaseIssue(
  ctx: FactoryContext,
  projectId: string,
  req: FactoryReleaseRequest,
  by: FactoryHoldBy,
  confirmed?: ConfirmedInterruption,
): Promise<FactoryHoldResult> {
  const issue = knownIssue(ctx, projectId, req.issueNumber);
  const loop = ctx.store.loopOrNew(projectId, ctx.now());
  const recorded = loop.holds.some((h) => h.issueNumber === issue.number);
  const labelled = issue.labels.includes(FACTORY_HOLD_LABEL);
  let item = itemOf(ctx, projectId, issue.number);
  const result = { issueNumber: issue.number, held: false, itemId: item?.id ?? null };
  if (!labelled && !recorded) {
    return { ...result, stage: item?.stage ?? null, message: `#${issue.number} wasn't held.` };
  }
  if (by === "pm" && !loop.holds.some((h) => h.issueNumber === issue.number && h.by === "pm"))
    throw conflict("Only a person can release this hold", "human_hold");
  if (by === "pm" && item?.stop && !dependencyStop(item)) {
    const hold = loop.holds.find((h) => h.issueNumber === issue.number);
    if (
      !confirmed ||
      !labelled ||
      !hold ||
      confirmed.holdAt !== hold.at ||
      confirmed.itemId !== item.id
    )
      throw conflict("Deliberate stop requires human review", "human_hold");
    if (!linkedStop(ctx, item, hold) || !recoveryAllowed(ctx, ctx.projects.get(projectId), item))
      throw conflict("Interruption no longer eligible", "human_hold");
    const stop = item.stop;
    item = ctx.store.updateItem(
      item.id,
      (i) => ({ ...i, operationalRelease: { hold, stop, mainSha: confirmed.mainSha } }),
      { touch: false, actor: "pm", origin: "release-confirmed" },
    );
  }
  try {
    if (labelled) await ctx.github.unlabelIssue(projectId, issue.number, [FACTORY_HOLD_LABEL]);
  } catch (error) {
    // DELETE may have succeeded even though the following GitHub read failed.
    // Never discard an approved handoff merely because its outcome is unknown.
    const live =
      confirmed && ctx.github.liveIssue
        ? await ctx.github.liveIssue(projectId, issue.number).catch(() => null)
        : null;
    if (confirmed && item && issueHeld(live))
      ctx.store.updateItem(item.id, (i) => ({ ...i, operationalRelease: undefined }), {
        touch: false,
      });
    throw error;
  }
  if (confirmed && item) item = parkRestart(ctx, ctx.store.item(item.id) ?? item);
  if (recorded) {
    ctx.store.saveLoop(
      {
        ...loop,
        holds: loop.holds.filter((h) => h.issueNumber !== issue.number),
      },
      { actor: by, origin: "release", reason: req.reason ?? "release", issue: issue.number },
    );
  }
  const parked = item && WAITING_STAGES.includes(item.stage) ? item : null;
  const released = parked && req.reason ? noteRelease(ctx, parked, by, req.reason) : item;
  if (req.reason) {
    await comment(
      ctx,
      projectId,
      issue.number,
      `released back into the factory loop by ${byWhom(by)}`,
      req.reason,
    );
  }
  return {
    ...result,
    stage: released?.stage ?? null,
    message: parked
      ? `Released: #${issue.number} goes on from the queue on the factory's next check.`
      : item
        ? `Released: #${issue.number} is ${item.stage}; nothing waits on the hold any more.`
        : `Released: the factory takes #${issue.number} in on its next check.`,
  };
}

/** The issue as last synced; 404 when CodeDen hasn't seen it, 409 outside a GitHub factory. */
function knownIssue(ctx: FactoryContext, projectId: string, number: number): GithubIssue {
  if (!isFactoryMode(ctx.projects.get(projectId).autonomyMode)) {
    throw conflict("The factory isn't on for this project", "not_a_factory");
  }
  if (!ctx.github.isGithubProject(projectId)) {
    throw conflict("Not a GitHub project", "not_a_github_project");
  }
  const issue = ctx.github.issue(projectId, number);
  if (!issue) {
    throw notFound(
      `Issue #${number} isn't known: it hasn't been synced from GitHub`,
      "issue_not_found",
    );
  }
  return issue;
}

/** The issue's newest work item (never an automatic revert, which carries the issue it reverted). */
function itemOf(ctx: FactoryContext, projectId: string, number: number): FactoryItem | undefined {
  return ctx.store
    .items(projectId)
    .find((i) => i.issue?.number === number && i.source !== "revert");
}

function heldMessage(number: number, item: FactoryItem | undefined): string {
  if (!item) return `Held: the factory won't take #${number} in until it is released.`;
  if (WAITING_STAGES.includes(item.stage)) {
    return `Held: #${number} is parked in the queue (not classified or started) until it is released.`;
  }
  if (ACTIVE_STAGES.includes(item.stage)) {
    return `Held, but #${number} is already in progress (${item.stage}), so it carries on. For a technically blocked builder only, call stop_session with the returned operationalHoldAt and a reason. Omit the link for a deliberate stop.`;
  }
  return `Held: #${number} is ${item.stage}; if it runs again, it waits in the queue until it is released.`;
}

function noteRelease(
  ctx: FactoryContext,
  item: FactoryItem,
  by: FactoryHoldBy,
  reason: string,
): FactoryItem {
  const note = `Released by ${by === "pm" ? "the PM" : "you"}: ${reason}`;
  return ctx.store.updateItem(item.id, (i) => ({ ...i, note }), { touch: false });
}

function byWhom(by: FactoryHoldBy): string {
  return by === "pm" ? "the project manager" : "a maintainer";
}

/** Say on the issue what happened and why; a comment GitHub refuses is only logged. */
async function comment(
  ctx: FactoryContext,
  projectId: string,
  number: number,
  what: string,
  reason: string,
): Promise<void> {
  await ctx.github
    .comment(projectId, number, `**CodeDen software factory**: ${what}: ${reason}`)
    .catch((error: unknown) => ctx.log?.(`factory: comment on #${number}: ${errorMessage(error)}`));
}

const interval = 30 * 60_000;
function schedule(now: Date, delay = interval) {
  return {
    startedAt: now.toISOString(),
    nextAt: new Date(now.getTime() + delay).toISOString(),
    attempts: 0,
  };
}

// The loop only asks. Label changes always require a PM decision with current evidence.
export function reviewHolds(ctx: FactoryContext, project: Project, loop: FactoryLoop): FactoryLoop {
  const now = ctx.now();
  const stamp = now.toISOString();
  let legacy = 0;
  const holds = loop.holds.map((h): FactoryHold => {
    if (h.by !== "pm" || h.review?.escalatedAt) return h;
    const item = itemOf(ctx, project.id, h.issueNumber);
    const technical = !!item?.stop && linkedStop(ctx, item, h);
    if (item?.stop && !dependencyStop(item) && !technical) return h;
    // A previously skipped interruption may already be past the original deadline.
    // Give its first actual notice a bounded window, never reset a consumed attempt.
    const r =
      technical &&
      h.review?.attempts === 0 &&
      !h.review.recoveredAt &&
      Date.parse(h.review.nextAt) <= now.getTime()
        ? { ...h.review, recoveredAt: stamp }
        : h.review;
    if (!r) return { ...h, review: schedule(now, interval + (legacy++ % 10) * 60_000) };
    if (Date.parse(r.nextAt) > now.getTime()) return h;
    const issue = ctx.github.issue(project.id, h.issueNumber);
    if (!issueHeld(issue) || !issue) return h;
    const status = diagnose(ctx, project, r);
    const id = `factory-hold-review-${project.id}-${h.issueNumber}-${h.at}`;
    const title = `Review PM hold #${h.issueNumber}`;
    const reason = `${h.reason ?? "reason undocumented"}. Exit: ${h.condition ?? "verify original reason against current scope"}.`;
    if (
      r.attempts >= 2 ||
      status.terminal ||
      now.getTime() - Date.parse(r.recoveredAt ?? r.startedAt) >= 4 * interval
    ) {
      const body = `${reason} PM review unresolved after ${r.attempts} requests (${status.receipt}, ${status.reason}). Inspect current evidence and assign the next action. Hold preserved.`;
      raiseInbox(ctx, {
        id,
        projectId: project.id,
        issue: { number: issue.number, url: issue.url, title: issue.title },
        kind: "run_failed",
        notify: "needs_you",
        priority: "high",
        title,
        body,
      });
      factoryNotice(ctx, {
        id: `escalate-${id}`,
        target: "orchestrator",
        projectId: project.id,
        event: "escalated",
        title,
        text: body,
        wake: !status.terminal,
      });
      return { ...h, review: { ...r, noticeId: undefined, escalatedAt: stamp } };
    }
    if (status.wait) return { ...h, review: r };
    const noticeId = `${id}-${r.attempts + 1}`;
    factoryNotice(ctx, {
      id: noticeId,
      projectId: project.id,
      target: "pm",
      event: "triage_needed",
      title,
      text: `${title} from ${h.at}. ${technical ? "This is a verified technical interruption tied to your operational hold. Inspect current main and release through factory_release_issue only if resolved. Release requeues the builder automatically. Do not retry separately." : ""} Historical reason only: ${reason} Inspect with factory_release_issue before deciding. inspection_only is not a CI rejection. If resolved, confirm with the returned evidence field and reason. Check held before reporting success. Reconcile latest evidence, stage documents, approvals and dependencies. Release only your own resolved technical hold. Protect deliberate stops, human and external holds. Record decision and route remaining work. Do not poll.`,
    });
    return {
      ...h,
      review: {
        ...r,
        attempts: r.attempts + 1,
        noticeId,
        nextAt: new Date(now.getTime() + interval).toISOString(),
      },
    };
  });
  return ctx.store.saveLoop({ ...loop, holds });
}
