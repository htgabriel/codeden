import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { events as history } from "../src/db/schema-core";
import { githubIssues } from "../src/db/schema-github";
import { inspectHold, ownsLabel } from "../src/mcp/tools/factory/hold-evidence";
import type { AppServices } from "../src/services/container";
import { linkedStop } from "../src/services/factory/operational-stop";
import { NoticeStore } from "../src/services/orchestration/notices";
import { createFactoryEnv, type FactoryEnv } from "./support/factory-env";

let env: FactoryEnv;
beforeEach(async () => {
  env = createFactoryEnv();
  await env.factory.setMode(env.project.id, {
    mode: "software_factory",
    limits: env.project.factoryLimits,
  });
});
afterEach(() => env.close());
const open = () =>
  env.gh.openIssue({
    projectId: env.project.id,
    title: "Access screen",
    author: "codeden",
    body: "Stage 01. Future decisions belong to stage 06.",
  });
const next = async () => {
  env.clock.offsetMs += 31 * 60000;
  await env.factory.tick(env.project.id);
};
const notices = () => env.notices.filter((n) => n.id.startsWith("factory-hold-review-"));
const reason = "Missing export, builder to supply";
const condition = "Strict contract passes";
it("persists review across restart and requires refreshed evidence to release only the PM hold", async () => {
  const issue = open(),
    human = open(),
    id = env.project.id;
  const issueNumber = issue.number;
  await env.factory.hold(id, { issueNumber, reason, condition }, "pm");
  await env.factory.hold(id, { issueNumber: human.number, reason: "manual" }, "user");
  env.restart();
  await next();
  expect(notices()).toHaveLength(1);
  const record = env.factory.data.loop(id)?.holds.find((h) => h.issueNumber === issueNumber);
  expect(record?.review?.attempts).toBe(1);
  expect(ownsLabel(record, "me", "me", env.now().toISOString())).toBe(false);
  const services = {
    factory: env.factory,
    sessionRepo: env.repo,
    github: {
      listPrs: () => [],
      getIssue: async () => issue,
      githubRepo: () => ({}),
      client: {
        run: async () => [
          {
            event: "labeled",
            label: { name: "factory:hold" },
            created_at: record?.at,
            actor: { login: "me" },
          },
        ],
      },
      connection: async () => ({ login: "me" }),
    },
  } as unknown as AppServices;
  const decide = async (evidence?: string) => {
    const request = { issueNumber, reason: "Builder supplied current stage evidence", evidence };
    return env.factory.decideHold(id, request, true, () =>
      inspectHold(services, id, request, true),
    ) as Promise<{ evidence?: string; changed?: boolean; held?: boolean; issue?: typeof issue }>;
  };
  for (const release of [true, false]) {
    const preview = await inspectHold(services, id, { issueNumber }, release);
    const args =
      preview && "confirmation" in preview ? preview.confirmation.requiredArguments : undefined;
    expect(args).not.toHaveProperty("reason");
    expect(args).not.toHaveProperty("condition");
    if (!args) throw new Error("missing inspection");
    const result = await env.factory.decideHold(id, args, release, () =>
      inspectHold(services, id, args, release),
    );
    expect(result).toMatchObject({
      changed: false,
      missing: release ? ["reason"] : ["reason", "condition"],
    });
    expect(issue.labels).toContain("factory:hold");
  }
  const inspection = await decide();
  expect(inspection.evidence).toBeTruthy();
  for (const response of [inspection, await decide()]) {
    expect(response).toMatchObject({
      changed: false,
      status: "inspection_only",
      missing: ["evidence"],
      confirmation: {
        tool: "factory_release_issue",
        requiredArguments: { issueNumber, evidence: inspection.evidence },
      },
    });
    expect(issue.labels).toContain("factory:hold");
  }
  issue.body += "\nStrict contract now passes. Stage 06 remains undecided.";
  const fresh = await decide(inspection.evidence);
  expect(fresh).toMatchObject({ changed: false, status: "evidence_changed" });
  expect(fresh.issue?.body).toContain("Stage 06");
  expect(issue.labels).toContain("factory:hold");
  expect((await decide(fresh.evidence)).held).toBe(false);
  expect(issue.labels).not.toContain("factory:hold");
  await expect(env.factory.release(id, { issueNumber: human.number }, "pm")).rejects.toThrow(
    /person/,
  );
  expect(human.labels).toContain("factory:hold");
  await next();
  expect(notices()).toHaveLength(1);
});
it("does not renew retries by reaffirming a hold, escalates once and stops", async () => {
  const issue = open(),
    id = env.project.id;
  const request = { issueNumber: issue.number, reason, condition };
  await env.factory.hold(id, request, "pm");
  env.db.db
    .insert(githubIssues)
    .values({ ...issue, syncedAt: env.now().toISOString() })
    .run();
  const history = new NoticeStore(env.db.db, env.store);
  await next();
  for (const n of notices()) history.create(n);
  expect(history.undelivered("pm", id)).toHaveLength(1);
  await env.factory.hold(id, request, "pm");
  env.restart();
  await next();
  await next();
  await next();
  expect(notices()).toHaveLength(2);
  expect(history.undelivered("pm", id)).toHaveLength(0);
  expect(env.notices.filter((n) => n.id.startsWith("escalate-factory-hold-review-"))).toHaveLength(
    1,
  );
  expect(env.factory.data.loop(id)?.holds[0]?.review?.escalatedAt).toBeTruthy();
  expect(issue.labels).toContain("factory:hold");
});

async function interrupt() {
  const id = env.project.id;
  const issue = env.gh.openIssue({
    projectId: id,
    title: "Add monthly members",
    labels: ["enhancement"],
    author: "codeden",
    body: "Publish contracts before implementing",
  });
  await env.factory.tick(id);
  const item = env.factory.data.items(id).find((i) => i.issue?.number === issue.number);
  if (!item?.builderSessionId) throw new Error(`Missing builder ${item?.stage}`);
  const sessionId = item.builderSessionId;
  await env.setStatus(sessionId, "idle");
  env.ranTurn(sessionId);
  env.repo.update(sessionId, (s) => ({
    ...s,
    result: {
      turnId: env.repo.rootTurnIds(s).at(-1),
      outcome: "blocked",
      summary: "Missing design export",
      changedFiles: [],
      at: env.now().toISOString(),
    },
  }));
  const request = { issueNumber: issue.number, reason, condition };
  const held = await env.factory.hold(id, request, "pm");
  expect(held.operationalHoldAt).toBeTruthy();
  env.factory.recordStop(id, sessionId, {
    by: "pm",
    reason: "design export unavailable",
    operationalHoldAt: held.operationalHoldAt,
  });
  await env.setStatus(sessionId, "stopped");
  await env.factory.tick(id);
  const current = () => env.factory.data.item(item.id);
  expect(current()?.stage).toBe("failed");
  const label = {
    event: "labeled",
    label: { name: "factory:hold" },
    created_at: held.operationalHoldAt,
    actor: { login: "me" },
  };
  const events = [label];
  const decide = (evidence?: string) => {
    const services = {
      factory: env.factory,
      db: env.db.db,
      sessionRepo: env.repo,
      github: {
        listPrs: () => [],
        getIssue: async () => issue,
        githubRepo: () => ({}),
        client: { run: async () => events },
        connection: async () => ({ login: "me" }),
      },
    } as unknown as AppServices;
    const args = { issueNumber: issue.number, reason: "Contracts integrated", evidence };
    return env.factory.decideHold(id, args, true, () =>
      inspectHold(services, id, args, true),
    ) as Promise<{ evidence?: string; held?: boolean }>;
  };
  return { issue, id, item, current, decide, events, label };
}

it("reconciles a linked PM interruption after failed pre-CI release, downtime and restart through builder dispatch", async () => {
  const { id, item, current, issue, decide } = await interrupt();
  env.gh.main.checks = "pending";
  await expect(decide()).rejects.toThrow(/CI/);
  expect(issue.labels).toContain("factory:hold");
  env.restart();
  env.clock.offsetMs += 3 * 3600000;
  env.gh.main.checks = "success";
  await env.factory.tick(id);
  expect(notices()).toHaveLength(1);
  const first = await decide();
  expect(first.evidence).toBeTruthy();
  env.gh.main.sha = "b".repeat(40);
  const fresh = await decide(first.evidence);
  expect(fresh.evidence).not.toBe(first.evidence);
  expect((await decide(fresh.evidence)).held).toBe(false);
  expect(current()).toMatchObject({
    stage: "backlog",
    attempts: item.attempts,
    itemBudgetSince: item.itemBudgetSince,
    operationalRelease: {
      hold: { by: "pm", reason },
      stop: { sessionId: item.builderSessionId, by: "pm" },
    },
  });
  env.restart();
  await env.factory.tick(id);
  await env.factory.tick(id);
  expect(current()?.stage).toBe("building");
  expect(current()?.builderSessionId).not.toBe(item.builderSessionId);
  expect(env.starts).toHaveLength(2);
});
it("protects later relabels, unknown actors, governance, trust, user stops and spend", async () => {
  const { id, item, current, issue, decide, events, label } = await interrupt();
  const token = (await decide()).evidence;
  events.push({ ...label, created_at: new Date(env.now().getTime() + 1000).toISOString() });
  await expect(decide(token)).rejects.toThrow(/Human/);
  events.pop();
  label.actor.login = "unknown";
  await expect(decide(token)).rejects.toThrow(/Human/);
  label.actor.login = "me";
  env.updateProject({ killSwitch: true });
  await expect(decide(token)).rejects.toThrow(/governance/);
  env.updateProject({ killSwitch: false });
  env.spend.usd = 999;
  await expect(decide(token)).rejects.toThrow(/budget/);
  env.spend.usd = 0;
  env.factory.data.updateItem(item.id, (i) => ({ ...i, trust: "untrusted" }));
  await expect(decide(token)).rejects.toThrow(/Deliberate/);
  const previous = current()?.stop;
  if (!previous) throw new Error("missing stop");
  for (const stop of [
    { ...previous, operationalHoldAt: null },
    { ...previous, by: "user" as const },
  ]) {
    env.factory.data.updateItem(item.id, (i) => ({
      ...i,
      trust: "trusted",
      stop,
      reason: stop.by === "user" ? `Stopped by you: ${stop.reason}` : i.reason,
    }));
    await expect(decide(token)).rejects.toThrow(/Deliberate/);
    expect(() => env.factory.retry(id, item.id, undefined, "pm")).toThrow(/Retry/);
  }
  expect(issue.labels).toContain("factory:hold");
  expect(env.starts).toHaveLength(1);
});
it("escalates once when a linked interruption cannot be released", async () => {
  const { decide, issue } = await interrupt();
  env.gh.main.checks = "failure";
  for (let i = 0; i < 4; i++) {
    await next();
    await expect(decide()).rejects.toThrow(/CI/);
  }
  expect(notices()).toHaveLength(2);
  expect(env.notices.filter((n) => n.id.startsWith("escalate-factory-hold-review-"))).toHaveLength(
    1,
  );
  expect(issue.labels).toContain("factory:hold");
});

it("survives a failed label write and process exit after unlabel", async () => {
  const { decide, current, issue, id } = await interrupt();
  const token = (await decide()).evidence;
  const unlabel = vi.spyOn(env.gh, "unlabelIssue").mockRejectedValueOnce(new Error("offline"));
  await expect(decide(token)).rejects.toThrow(/offline/);
  expect(current()?.stage).toBe("failed");
  expect(current()?.operationalRelease).toBeUndefined();
  expect(issue.labels).toContain("factory:hold");
  unlabel.mockRestore();
  const remove = env.gh.unlabelIssue.bind(env.gh);
  vi.spyOn(env.gh, "unlabelIssue").mockImplementationOnce(async (...args) => {
    await remove(...args);
    throw new Error("read after delete failed");
  });
  vi.spyOn(env.gh, "liveIssue").mockRejectedValueOnce(new Error("network unavailable"));
  await expect(decide(token)).rejects.toThrow(/read after delete/);
  expect(current()?.operationalRelease?.stop.by).toBe("pm");
  expect(issue.labels).not.toContain("factory:hold");
  env.restart();
  await env.factory.tick(id);
  await env.factory.tick(id);
  expect(current()?.stage).toBe("building");
  expect(env.starts).toHaveLength(2);
});

it("requires the legacy inspection, hold and stop in one PM turn with matching IDs", async () => {
  const { id, current, issue } = await interrupt();
  const hold = env.factory.data.loop(id)?.holds[0];
  const stored = current();
  if (!hold || !stored?.stop) throw new Error("missing stop");
  const { operationalHoldAt: _, ...stop } = stored.stop;
  const legacy = { ...stored, stop };
  const session = env.repo.get(stop.sessionId);
  env.repo.create(
    {
      ...session,
      id: "pm-history",
      role: "pm",
      status: "idle",
      archivedAt: null,
      workKey: "pm:app",
      rootThreadId: null,
      branch: null,
      worktreePath: null,
    },
    { workspaceMode: "worktree", workspaceFallback: null, forced: null, queuedBehind: [] },
  );
  const insert = (tool: string, ts: string, input: object, output: object, turnId = "one") =>
    env.db.db
      .insert(history)
      .values({
        sessionId: "pm-history",
        type: "agent.item.completed",
        ts,
        payload: {
          turnId,
          item: {
            tool,
            server: "codeden",
            kind: "tool_call",
            status: "completed",
            input,
            output: { truncated: false, text: JSON.stringify(output) },
          },
        },
      })
      .run();
  const issueNumber = issue.number,
    sessionId = session.id;
  insert(
    "factory_hold_issue",
    hold.at,
    { issueNumber },
    {
      status: "inspection_only",
      stage: "building",
      issue: { number: issueNumber },
      evidence: "proof",
      builder: {
        id: sessionId,
        status: "idle",
        turnId: session.result?.turnId,
        result: session.result,
      },
    },
  );
  insert(
    "factory_hold_issue",
    hold.at,
    { issueNumber, evidence: "proof", reason, condition },
    { held: true, stage: "building", itemId: legacy.id, issueNumber },
  );
  expect(linkedStop(env.factory.ctx, legacy, hold)).toBe(false);
  insert(
    "stop_session",
    stop.at,
    { sessionId, reason: stop.reason },
    { status: "stopped", sessionId, factoryItemId: legacy.id },
  );
  env.restart();
  expect(linkedStop(env.factory.ctx, legacy, hold)).toBe(true);
  expect(linkedStop(env.factory.ctx, legacy, { ...hold, condition: "replaced" })).toBe(false);
  expect(linkedStop(env.factory.ctx, { ...legacy, id: "other" }, hold)).toBe(false);
  insert(
    "stop_session",
    stop.at,
    { sessionId, reason: stop.reason },
    { status: "stopped", sessionId, factoryItemId: legacy.id },
    "another",
  );
  expect(linkedStop(env.factory.ctx, legacy, hold)).toBe(false);
});
