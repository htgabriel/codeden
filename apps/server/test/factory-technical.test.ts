import { agentEventToNewEvent } from "@codeden/contracts";
import { afterEach, expect, it } from "vitest";
import { createFactoryEnv, type FactoryEnv } from "./support/factory-env";
import { factorySteps } from "./support/factory-steps";

let env: FactoryEnv;
afterEach(() => env?.close());
const { backlogItem, enable, item, tick, openPr } = factorySteps(() => env);
it("#1506 waits for the provider across restart without cancelling AutoRetry", async () => {
  env = createFactoryEnv();
  await enable();
  const { id } = backlogItem();
  await tick();
  const sid = item(id).builderSessionId as string;
  env.ranTurn(sid);
  const threadId = env.repo.get(sid).rootThreadId as string;
  const turnId = "limited";
  const retryAt = new Date(env.now().getTime() + 3600000).toISOString();
  env.store.append([
    agentEventToNewEvent(sid, { type: "turn.started", threadId, turnId }),
    agentEventToNewEvent(sid, {
      type: "turn.failed",
      threadId,
      turnId,
      error: { message: "limit", kind: "usage_limit", retryAt },
    }),
  ]);
  await env.setStatus(sid, "idle");
  await tick();
  env.restart();
  await tick();
  expect(env.messages).toHaveLength(0);
  expect(item(id).note).toContain(retryAt);
  env.clock.offsetMs += 3800000;
  await tick();
  await tick();
  expect(env.messages.map((m) => m.sessionId)).toEqual([sid]);
});
it("requires a green main and recovered PR for a PM technical resume", async () => {
  env = createFactoryEnv({ limits: { pauseAfterConsecutiveFailures: 1 } });
  await enable("software_factory", { tuning: { maxFixAttempts: 0 } });
  const { id } = backlogItem();
  await tick();
  const { pr } = await openPr(id, "failure");
  await tick();
  await tick();
  const project = env.project.id;
  expect(env.factory.data.loop(project)?.state).toBe("paused");
  const resume = () => env.factory.resumeTechnical(project, id);
  await expect(resume()).rejects.toThrow();
  pr.checks = "success";
  env.gh.main.checks = "pending";
  await expect(resume()).rejects.toThrow();
  env.gh.main.checks = "success";
  const checks = item(id).checks;
  env.factory.data.updateItem(id, (i) => ({
    ...i,
    checks: [
      ...checks,
      {
        name: "ui_evidence",
        state: "fail",
        detail: "missing",
        escalate: false,
        at: env.now().toISOString(),
      },
    ],
  }));
  await expect(resume()).rejects.toThrow();
  env.factory.data.updateItem(id, (i) => ({ ...i, checks }));
  const transitions: unknown[] = [];
  const off = env.store.subscribe((events) => {
    for (const event of events)
      if (event.type === "factory.loop.updated") transitions.push(event.payload);
  });
  await resume();
  off();
  expect(transitions).toContainEqual(
    expect.objectContaining({
      transition: expect.objectContaining({
        actor: "pm",
        before: "paused",
        after: "idle",
        pr: pr.ref.number,
        sha: pr.headSha,
      }),
    }),
  );
  expect(env.factory.data.loop(project)?.state).toBe("idle");
  expect(item(id).stage).toBe("failed");
  await expect(resume()).rejects.toThrow();
});
it("routes a billing incident once without a builder", async () => {
  env = createFactoryEnv();
  await enable();
  env.gh.main.checks = "failure";
  env.gh.main.failed = ["billing unavailable"];
  await tick();
  await tick();
  expect(env.starts).toHaveLength(0);
  expect(env.notices.filter((n) => n.title.includes("billing"))).toHaveLength(1);
});
it("reconciles a late draft without marking ready or sending a second builder", async () => {
  env = createFactoryEnv();
  await enable();
  const { id } = backlogItem();
  await tick();
  const { pr } = await openPr(id);
  pr.ref.state = "draft";
  env.factory.data.updateItem(id, (i) => ({
    ...i,
    trust: "trusted",
    stage: "failed",
    failureKind: "checks",
    reason: "The builder finished without a pull request (no pull request)",
  }));
  await tick();
  env.restart();
  await tick();
  expect(item(id).note).toMatch(/Late draft/);
  expect(item(id).stage).toBe("failed");
  expect(env.starts).toHaveLength(1);
  pr.ref.state = "open";
  await tick();
  expect(item(id).pr?.number).toBe(pr.ref.number);
  expect(item(id).stage).toBe("verifying");
});
