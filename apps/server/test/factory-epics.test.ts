import { afterEach, beforeEach, expect, it } from "vitest";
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
