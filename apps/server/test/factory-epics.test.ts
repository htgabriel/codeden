import { afterEach, beforeEach, expect, it } from "vitest";
import { githubIssues } from "../src/db/schema-github";
import { blockedBy } from "../src/services/factory/backlog";
import { NoticeStore } from "../src/services/orchestration/notices";
import { sampleSession } from "./helpers";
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
const tick = () => env.factory.tick(env.project.id);
const open = (labels: string[] = [], author = "codeden") =>
  env.gh.openIssue({
    projectId: env.project.id,
    title: "Épico · Exportar histórico",
    body: "Approved. Download all matching records as CSV, respecting filters and permissions.",
    author,
    labels,
  });
const notices = () => env.notices.filter((n) => n.title.startsWith("Epic #"));

it("routes an unsplit specification to the PM, retries once and never starts a builder", async () => {
  open();
  await tick();
  await tick();
  expect(notices()).toHaveLength(1);
  expect(env.factory.data.items(env.project.id)[0]).toMatchObject({
    stage: "candidate",
    epic: { request: "plan", children: [] },
  });
  for (let i = 0; i < 3; i++) {
    env.clock.offsetMs += 31 * 60000;
    await tick();
  }
  expect(notices()).toHaveLength(2);
  env.restart();
  env.clock.offsetMs += 6 * 3600_000;
  await tick();
  const parent = env.factory.data.items(env.project.id)[0];
  if (!parent) throw new Error("missing epic");
  expect(env.inbox.find(`factory-epic-${parent.id}`)).toMatchObject({
    status: "open",
    priority: "high",
    notify: "needs_you",
  });
  expect(
    env.notices.filter((n) => n.target === "orchestrator" && n.title.includes("PM escalation")),
  ).toHaveLength(1);
  expect(notices()).toHaveLength(2);
  expect(env.factory.data.items(env.project.id)[0]?.builderSessionId).toBeNull();
});

it("honors the human hold and never plans for a stranger", async () => {
  open(["factory:hold"]);
  open([], "stranger");
  await tick();
  expect(notices()).toHaveLength(0);
});

it("tracks PM references across ticks and requires current green main plus an integrated report", async () => {
  const { number, url } = open();
  await tick();
  const { id } = env.project;
  const plan = (children: number[]) => env.factory.recordEpic(id, { number, children });
  await expect(plan([number])).rejects.toThrow();
  await expect(plan([9999])).rejects.toThrow();
  const child = env.factory.data.createItem({
    projectId: id,
    workKey: "issue:5",
    source: "issue",
    title: "Export",
    summary: "",
    stage: "watching",
    issue: { number: 5, title: "Export", url: "https://github.com/acme/app/issues/5" },
    pr: { number: 6, title: "Export", url: "https://github.com/acme/app/pull/6", state: "merged" },
    mergeSha: "b".repeat(40),
  });
  await expect(plan([5, 5])).rejects.toThrow();
  await plan([5]);
  const report = (sha: string) =>
    env.factory.recordEpic(id, { number, report: { url: `${url}#issuecomment-111`, sha } });
  const head = "a".repeat(40);
  env.gh.main.sha = head;
  await expect(report(head)).rejects.toThrow(/incomplete/);
  env.factory.data.updateItem(child.id, (i) => ({ ...i, stage: "merged" }));
  env.gh.main.checks = "pending";
  await tick();
  expect(notices()).toHaveLength(1);
  env.gh.main.checks = "success";
  await tick();
  expect(notices().at(-1)?.title).toContain("integrate");
  await expect(report("c".repeat(40))).rejects.toThrow(/current green/);
  await report(head);
  await tick();
  expect((await env.factory.recordEpic(id, { number })).report?.sha).toBe(head);
  expect(env.factory.data.items(id, ["candidate"])).toHaveLength(1);
});

it("947375: preserve #1487 after #1505 and require the existing continuation plus integrated evidence", async () => {
  const projectId = env.project.id;
  const issue = (number: number, body: string, labels: string[] = []) => {
    const live = env.gh.openIssue({
      projectId,
      title: `Stage ${number}`,
      author: "codeden",
      body,
      labels,
    });
    live.number = number;
    return live;
  };
  const original = issue(1487, "Two deliveries");
  const follow = issue(1506, "Continua\u00e7\u00e3o de #1487, no epico #1485", ["factory:hold"]);
  const successor = issue(1488, "Depends on #1487", ["factory:hold"]);
  const merged = (n: number, pr: number) =>
    env.factory.data.createItem({
      projectId,
      workKey: `issue:${n}`,
      source: "issue",
      title: `Stage ${n}`,
      summary: "",
      trust: "trusted",
      stage: "merged",
      issue: { number: n, url: original.url, title: "Stage" },
      pr: {
        number: pr,
        state: "merged",
        title: "Delivery",
        url: `https://github.com/acme/app/pull/${pr}`,
      },
    });
  const first = merged(1487, 1505);
  await tick();
  const current = () => {
    const row = env.factory.data.item(first.id);
    if (!row) throw new Error("missing issue");
    return row;
  };
  expect(current()).toMatchObject({
    stage: "merged",
    epic: { partial: true, request: "plan", attempts: 1, children: [1506] },
  });
  expect(notices()).toHaveLength(1);
  expect(env.gh.issues).toHaveLength(3);
  const register = (children: number[]) =>
    env.factory.recordEpic(projectId, { number: 1487, children });
  await register([follow.number]);
  env.restart();
  await tick();
  expect(current().note).toContain("#1506");
  expect(successor.labels).toContain("factory:hold");
  const blocked = () =>
    blockedBy({ ...current(), dependsOn: [1487] }, new Map([[1487, current()]]));
  expect(blocked()).toEqual([1487]);
  follow.labels = [];
  follow.state = "closed";
  merged(1506, 1507);
  env.gh.main.sha = "a".repeat(40);
  env.gh.main.checks = "success";
  await tick();
  expect(blocked()).toEqual([1487]);
  expect(current().epic?.request).toContain("integrate");
  await env.factory.recordEpic(projectId, {
    number: 1487,
    report: { url: `${original.url}#issuecomment-123`, sha: env.gh.main.sha },
  });
  expect(blocked()).toEqual([]);
  expect(successor.labels).toContain("factory:hold");
});

it("retires a queued PM request before retry or escalation, including after restart", async () => {
  const live = open();
  env.db.db
    .insert(githubIssues)
    .values({ ...live, syncedAt: env.now().toISOString() })
    .run();
  const history = new NoticeStore(env.db.db, env.store);
  for (let attempt = 1; attempt <= 2; attempt++) {
    await tick();
    const latest = notices().at(-1);
    if (!latest) throw new Error("missing notice");
    history.create(latest);
    expect(history.undelivered("pm", env.project.id).map((n) => n.id)).toEqual([latest.id]);
    env.clock.offsetMs += 31 * 60000;
    env.restart();
  }
  await tick();
  expect(history.undelivered("pm", env.project.id)).toHaveLength(0);
  expect(env.factory.data.items(env.project.id)[0]?.note).toContain("queued");
});

it("does not spend a request while the resident provider has a known reset", async () => {
  const pm = {
    ...sampleSession,
    role: "pm" as const,
    status: "idle" as const,
    projectId: env.project.id,
  };
  env.store.append([{ type: "session.created", sessionId: pm.id, payload: { session: pm } }]);
  const reset = new Date(env.now().getTime() + 42 * 60000).toISOString();
  env.rateLimits.push({
    provider: pm.provider,
    status: "limited",
    resetsAt: reset,
    observedAt: env.now().toISOString(),
  });
  open();
  await tick();
  expect(notices()).toHaveLength(0);
  expect(env.factory.data.items(env.project.id)[0]?.note).toContain(reset);
  env.restart();
  env.clock.offsetMs += 43 * 60000;
  await tick();
  expect(notices()).toHaveLength(1);
});

it("ignores untrusted dependencies, rechecks a reopened prerequisite and accepts verified full delivery without dummy work", async () => {
  const projectId = env.project.id;
  const stage = env.gh.openIssue({ projectId, title: "Complete delivery", author: "codeden" });
  const { number, url, title } = stage;
  const first = env.factory.data.createItem({
    projectId,
    workKey: `issue:${number}`,
    source: "issue",
    title,
    summary: "",
    trust: "trusted",
    stage: "merged",
    issue: { number, url, title },
    pr: { number: 33, state: "merged", title, url },
  });
  env.gh.openIssue({
    projectId,
    title: "Untrusted",
    author: "stranger",
    body: `Depends on #${number}`,
  });
  await tick();
  expect(env.factory.data.item(first.id)?.epic).toBeUndefined();
  env.gh.openIssue({
    projectId,
    title: "Next",
    author: "codeden",
    labels: ["factory:hold"],
    body: `Depends on #${number}`,
  });
  await tick();
  expect(notices()).toHaveLength(1);
  stage.state = "closed";
  await tick();
  expect(env.factory.data.item(first.id)?.epic?.request).toBe("closed");
  stage.state = "open";
  env.clock.offsetMs += 1000;
  await tick();
  expect(notices()).toHaveLength(2);
  const report = { url: `${url}#issuecomment-123`, sha: "b".repeat(40) };
  env.gh.main.sha = report.sha;
  env.gh.main.checks = "pending";
  await expect(env.factory.recordEpic(projectId, { number, report })).rejects.toThrow(/green/);
  env.gh.main.checks = "success";
  await env.factory.recordEpic(projectId, { number, report });
  await tick();
  expect(env.factory.data.item(first.id)?.epic?.report).toEqual(report);
  expect(notices()).toHaveLength(2);
});

it("a different PM question cannot hide an unanswered assignment forever", async () => {
  const pm = {
    ...sampleSession,
    role: "pm" as const,
    status: "idle" as const,
    projectId: env.project.id,
  };
  env.store.append([{ type: "session.created", sessionId: pm.id, payload: { session: pm } }]);
  const stamp = env.now().toISOString();
  env.inbox.put({
    id: "other-question",
    kind: "question",
    status: "open",
    priority: "normal",
    notify: "needs_you",
    title: "Another task",
    body: null,
    projectId: pm.projectId,
    sessionId: pm.id,
    threadId: null,
    itemId: null,
    requestId: null,
    issue: null,
    pr: null,
    automationRunId: null,
    createdAt: stamp,
    updatedAt: stamp,
    resolvedAt: null,
    resolution: null,
  });
  open();
  await tick();
  env.restart();
  env.clock.offsetMs += 121 * 60000;
  await tick();
  expect(notices()).toHaveLength(0);
  expect(
    env.notices.some((n) => n.target === "orchestrator" && n.title.includes("PM escalation")),
  ).toBe(true);
  expect(env.inbox.find("other-question")?.status).toBe("open");
});
