import type { FactoryHold, FactoryItem, Project } from "@codeden/contracts";
import { and, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { events } from "../../db/schema-core";
import { conflict } from "../errors";
import { findRoleSession } from "../orchestration/role-queries";
import { budgetSpend, type FactoryContext } from "./context";
import { overItemBudget } from "./item-budget";
import { budgetExceeded, hasBudget, localDay } from "./policy";
import { unlinkedBuilderPr } from "./spec-early-pr";
import { endedByStop } from "./stops";

const call = z.object({
  turnId: z.string().min(1),
  item: z.object({
    kind: z.literal("tool_call"),
    server: z.literal("codeden"),
    tool: z.string(),
    status: z.literal("completed"),
    input: z.record(z.string(), z.unknown()),
    output: z.object({ text: z.string(), truncated: z.literal(false) }),
  }),
});
const inspection = z.object({
  status: z.literal("inspection_only"),
  evidence: z.string().min(1),
  stage: z.literal("building"),
  issue: z.object({ number: z.number() }),
  builder: z.object({
    id: z.string(),
    status: z.literal("idle"),
    turnId: z.string(),
    result: z.object({
      turnId: z.string(),
      outcome: z.literal("blocked"),
      changedFiles: z.array(z.string()).length(0),
    }),
  }),
});

// Legacy proof is the actual inspection -> confirmed hold -> stop in one PM turn.
// No inference from a reason, proximity alone or a GitHub label. New stops never use this path.
export function legacyLink(
  ctx: FactoryContext,
  item: FactoryItem,
  hold: FactoryHold,
  turnId: string,
) {
  const pm = findRoleSession(ctx.db, "pm", item.projectId);
  const stop = item.stop;
  if (
    !pm ||
    !stop ||
    stop.operationalHoldAt !== undefined ||
    Date.parse(stop.at) - Date.parse(hold.at) > 60000
  )
    return false;
  const rows = ctx.db
    .select({ payload: events.payload, ts: events.ts })
    .from(events)
    .where(
      and(
        eq(events.sessionId, pm.id),
        eq(events.type, "agent.item.completed"),
        gte(events.ts, new Date(Date.parse(hold.at) - 120000).toISOString()),
        lte(events.ts, new Date(Date.parse(stop.at) + 60000).toISOString()),
      ),
    )
    .orderBy(events.seq)
    .limit(101)
    .all();
  if (rows.length > 100) return false;
  const calls = rows.flatMap((row) => {
    const v = call.safeParse(row.payload).data;
    return v ? [{ ...v, ts: row.ts }] : [];
  });
  const matching = calls.filter(
    (c) =>
      c.item.tool === "stop_session" &&
      c.item.input.sessionId === stop.sessionId &&
      c.ts >= stop.at,
  );
  if (matching.length !== 1) return false;
  const end = matching[0];
  if (!end) return false;
  const same = calls.filter((c) => c.turnId === end.turnId);
  const i = same.indexOf(end);
  const park = same[i - 1],
    read = same[i - 2];
  if (
    !park ||
    !read ||
    park.item.tool !== "factory_hold_issue" ||
    read.item.tool !== "factory_hold_issue" ||
    read.ts > hold.at ||
    park.ts < hold.at ||
    park.ts > stop.at ||
    read.item.input.issueNumber !== hold.issueNumber ||
    park.item.input.issueNumber !== hold.issueNumber ||
    park.item.input.condition !== hold.condition ||
    park.item.input.reason !== hold.reason ||
    end.item.input.reason !== stop.reason
  )
    return false;
  try {
    const proof = inspection.parse(JSON.parse(read.item.output.text));
    const held = JSON.parse(park.item.output.text);
    const stopped = JSON.parse(end.item.output.text);
    return (
      proof.evidence === park.item.input.evidence &&
      proof.issue.number === hold.issueNumber &&
      proof.builder.id === stop.sessionId &&
      proof.builder.turnId === turnId &&
      proof.builder.result.turnId === turnId &&
      held.held === true &&
      held.issueNumber === hold.issueNumber &&
      held.itemId === item.id &&
      held.stage === "building" &&
      stopped.factoryItemId === item.id &&
      stopped.sessionId === stop.sessionId &&
      stopped.status === "stopped"
    );
  } catch {
    return false;
  }
}

export function linkedStop(ctx: FactoryContext, item: FactoryItem, hold: FactoryHold | undefined) {
  const stop = item.stop;
  if (
    hold?.by !== "pm" ||
    !hold.condition ||
    !hold.review ||
    hold.issueNumber !== item.issue?.number ||
    stop?.by !== "pm" ||
    stop.sessionId !== item.builderSessionId ||
    stop.at < hold.at ||
    !endedByStop(item) ||
    item.source !== "issue" ||
    item.trust !== "trusted" ||
    item.pr ||
    item.reviewerSessionId
  )
    return false;
  const s = ctx.repo.find(stop.sessionId)?.session;
  if (
    s?.status !== "stopped" ||
    s.projectId !== item.projectId ||
    s.workKey !== item.workKey ||
    s.pr ||
    s.result?.outcome !== "blocked" ||
    s.result.changedFiles?.length !== 0 ||
    !s.result.turnId ||
    s.result.turnId !== ctx.repo.rootTurnIds(s).at(-1) ||
    s.result.at > hold.at
  )
    return false;
  return stop.operationalHoldAt === hold.at || legacyLink(ctx, item, hold, s.result.turnId);
}

export function recoveryAllowed(ctx: FactoryContext, project: Project, item: FactoryItem) {
  const loop = ctx.store.loop(project.id);
  const limits = project.factoryLimits;
  return (
    !!loop &&
    !project.killSwitch &&
    !ctx.settings.get().factory.killSwitch &&
    !project.archivedAt &&
    !loop.drain &&
    !["stopped", "paused"].includes(loop.state) &&
    hasBudget(limits) &&
    !budgetExceeded(
      budgetSpend(ctx, project.id, localDay(ctx.now()), limits, loop.budgetReset),
      limits,
    ) &&
    !overItemBudget(ctx, project, item) &&
    !unlinkedBuilderPr(ctx, item) &&
    item.trust === "trusted" &&
    !item.pr
  );
}

// A confirmed intent survives a restart between label removal and requeue.
export function parkRestart(ctx: FactoryContext, item: FactoryItem) {
  const approval = item.operationalRelease;
  if (
    !approval ||
    !item.stop ||
    approval.stop.at !== item.stop.at ||
    approval.stop.sessionId !== item.stop.sessionId ||
    !linkedStop(ctx, item, approval.hold) ||
    !recoveryAllowed(ctx, ctx.projects.get(item.projectId), item)
  )
    throw conflict("Technical interruption no longer eligible", "human_hold");
  const { hold, stop, mainSha } = approval;
  return ctx.store.updateItem(
    item.id,
    (i) => ({
      ...i,
      stage: i.type ? "backlog" : "candidate",
      stop: null,
      operationalRelease: { hold, stop, mainSha },
      builderSessionId: null,
      builderProvider: null,
      reviewerSessionId: null,
      reviewerProvider: null,
      reviewerNote: null,
      investigation: null,
      specApproval: null,
      sessionsArchivedAt: null,
      review: null,
      agentReview: null,
      checks: [],
      reason: null,
      finishedAt: null,
      failureKind: null,
      note: "Technical interruption resolved; awaiting normal scheduling",
    }),
    { actor: "pm", origin: "release", sha: mainSha },
  );
}

export class ConfirmedInterruption {
  constructor(
    readonly mainSha: string,
    readonly holdAt: string,
    readonly itemId: string,
  ) {}
}
