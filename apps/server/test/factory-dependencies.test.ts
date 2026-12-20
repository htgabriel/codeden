import { afterEach, expect, it, vi } from "vitest";
import { createIssue, triageIssue } from "../src/mcp/tools/pm/github";
import { GithubFactoryPort } from "../src/services/factory/github-port";
import type { GithubService } from "../src/services/github/github-service";
import { createFactoryEnv, type FactoryEnv } from "./support/factory-env";
import { factorySteps } from "./support/factory-steps";

let env: FactoryEnv;

import { TEST_START } from "./support/test-clock";

afterEach(() => {
  env?.close();
  vi.useRealTimers();
});
const { item, enable, tick, openPr, review } = factorySteps(() => env);
it("files future work now, starts independent issues and unblocks the next build on merge", async () => {
  env = createFactoryEnv({ limits: { maxConcurrentSessions: 6 } });
  await enable("dark_factory", { tuning: { minBacklog: 2 } });
  await tick();
  const id = env.project.id;
  const scout = env.repo.get((await env.factory.status(id)).scout?.sessionId as string);
  const file = (title: string, dependsOn?: number[]) =>
    env.factory.fileIssue(scout, {
      title,
      summary: title,
      type: "feature",
      priority: "normal",
      acceptanceCriteria: ["Counter increments"],
      dependsOn,
    });
  await expect(file("Invalid", [999])).rejects.toThrow();
  const first = await file("Counter core");
  const blocked = await file("Counter history", [first.issue?.number ?? -1]);
  const other = await file("Keyboard bindings");
  await env.setStatus(scout.id, "idle");
  await tick();
  expect(item(first.itemId).stage).toBe("building");
  expect(item(other.itemId).stage).toBe("building");
  expect(item(blocked.itemId).stage).toBe("backlog");
  await openPr(first.itemId, "success");
  await tick();
  expect(item(blocked.itemId).stage).toBe("backlog");
  review(first.itemId);
  await tick();
  expect(env.gh.merges).toHaveLength(1);
  expect(item(blocked.itemId).stage).toBe("backlog");
  await tick();
  expect(item(blocked.itemId).stage).toBe("building");
  expect((await env.factory.status(id)).scout?.rounds).toBe(2);
});

it("backs off after an empty round and flags repeated rounds without work", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(TEST_START);
  const later = (ms: number) => vi.setSystemTime(Date.now() + ms);
  env = createFactoryEnv();
  await enable("dark_factory", { tuning: { minBacklog: 2, discoveryIntervalMin: 30 } });
  const id = env.project.id;
  const state = () => env.factory.status(id);
  const finishEmpty = async () => {
    const session = env.repo.get((await state()).scout?.sessionId as string);
    await env.factory.planRound(session, { lenses: [] });
    later(1_000);
    await env.setStatus(session.id, "idle");
    await tick();
  };
  await tick();
  await finishEmpty();
  later(3 * 60_000);
  await tick();
  expect((await state()).scout?.rounds).toBe(1);
  later(28 * 60_000);
  await tick();
  expect((await state()).scout?.rounds).toBe(2);
  await finishEmpty();
  expect((await state()).stallReason).toBeTruthy();
});

const issue = (title: string, body: string, labels: string[] = []) =>
  env.gh.openIssue({
    projectId: env.project.id,
    title,
    author: "codeden",
    labels: ["enhancement", ...labels],
    body,
  });
const byIssue = (n: number) =>
  env.factory.data.items(env.project.id).find((i) => i.issue?.number === n);

it("runs three issue stages with controlled builder and reviewer responses and waits for green main", async () => {
  env = createFactoryEnv();
  await enable();
  const a = issue("Add counter core", "Counter");
  const b = issue(
    "Add count storage",
    `Épico e fonte da verdade: #1485 (spec). Depende de #${a.number} integrado e validado.`,
  );
  const c = issue("Add count reset", `Depends on #${b.number}.`);
  await tick();
  expect(byIssue(b.number)?.dependsOn).toEqual([a.number]);
  expect(byIssue(c.number)?.dependsOn).toEqual([b.number]);
  for (const [i, current] of [a, b, c].entries()) {
    const id = byIssue(current.number)?.id as string;
    expect(item(id).stage, JSON.stringify([i, item(id).note])).toBe("building");
    expect(env.factory.data.items(env.project.id, ["building"])).toHaveLength(1);
    await env.factory.submitAnalysis(env.repo.get(item(id).builderSessionId as string), {
      decision: "implement",
      summary: "Missing",
      spec: current.title,
      acceptanceCriteria: ["Counter increments"],
    });
    const { pr } = await openPr(id);
    pr.linkedIssues = [current.number];
    await tick();
    review(id);
    await env.setStatus(item(id).reviewerSessionId as string, "idle");
    await tick();
    expect(env.gh.merges).toHaveLength(i + 1);
    expect(item(id).stage).toBe("watching");
    env.gh.main.checks = "pending";
    await tick();
    expect(env.factory.data.items(env.project.id, ["building"])).toHaveLength(0);
    env.gh.main.checks = "success";
    await tick();
    expect(item(id).stage).toBe("merged");
  }
  expect(env.factory.data.items(env.project.id)).toHaveLength(3);
});
it("parks cycles, missing references and human holds; reconciles edits", async () => {
  env = createFactoryEnv();
  await enable();
  const a = issue("Add count", "");
  const b = issue("Save count", `Depends on #${a.number}.`);
  a.body = `Depends on #${b.number}`;
  const c = issue("Clear count", "Depends on #99999.");
  const h = issue("Display count", "", ["factory:hold"]);
  await tick();
  expect(byIssue(a.number)?.note).toMatch(/cycle/);
  expect(byIssue(b.number)?.note).toMatch(/cycle/);
  expect(byIssue(c.number)?.note).toMatch(/unknown issue/);
  expect(byIssue(h.number)).toBeUndefined();
  await expect(
    env.factory.release(env.project.id, { issueNumber: h.number }, "pm"),
  ).rejects.toThrow(/person/);
  a.body = "Independent";
  await tick();
  expect(byIssue(a.number)?.stage).toBe("building");
  expect(byIssue(b.number)?.stage).toBe("backlog");
  expect(byIssue(h.number)).toBeUndefined();
});

it("only returns explicit PM dependency stops after the hold ends; retains cost limits", async () => {
  env = createFactoryEnv();
  await enable();
  const waiting = issue("Waiting for core", "Depends on #999.");
  const manual = issue("Waiting for product", "Depends on #999.");
  await tick();
  for (const current of [waiting, manual]) {
    const id = byIssue(current.number)?.id as string;
    const by = current === waiting ? "pm" : "user";
    env.factory.data.updateItem(id, (i) => ({
      ...i,
      stage: "failed",
      stop: {
        sessionId: "stopped-builder",
        by,
        at: new Date().toISOString(),
        reason: "Depends on #999",
      },
      reason:
        by === "pm" ? "Stopped by the PM: Depends on #999" : "Stopped by you: Depends on #999",
    }));
    await env.factory.hold(
      env.project.id,
      { issueNumber: current.number, reason: "Depends on #999", condition: "Core integrated" },
      "pm",
    );
  }
  await tick();
  expect(byIssue(waiting.number)?.stage).toBe("failed");
  env.restart();
  env.clock.offsetMs += 31 * 60_000;
  await tick();
  expect(
    env.notices.filter((n) => n.id.startsWith("factory-hold-review-")).map((n) => n.title),
  ).toEqual([`Review PM hold #${waiting.number}`]);
  await expect(
    env.factory.release(env.project.id, { issueNumber: manual.number }, "pm"),
  ).rejects.toThrow(/human/);
  await env.factory.release(
    env.project.id,
    { issueNumber: waiting.number, reason: "Core integrated" },
    "pm",
  );
  expect(manual.labels).toContain("factory:hold");
  await tick();
  expect(byIssue(waiting.number)?.stage).toBe("backlog");
  expect(byIssue(manual.number)?.stage).toBe("failed");
});

it("does not allow triage to override factory hold ownership", () => {
  const triage = { number: 1, decision: "ready" };
  const labels = [" FACTORY:Hold "];
  expect(createIssue.input.safeParse({ title: "test", body: "test", labels }).success).toBe(false);
  expect(triageIssue.input.safeParse({ ...triage, labels }).success).toBe(false);
  expect(
    triageIssue.input.safeParse({ ...triage, removeLabels: ["bug", " FACTORY:Hold "] }).success,
  ).toBe(false);
  expect(triageIssue.input.safeParse({ ...triage, removeLabels: ["bug"] }).success).toBe(true);
});

it("blocks partial references until the entire list is valid", async () => {
  env = createFactoryEnv();
  await enable();
  const mixed = issue("Add storage", "Depends on #2, #3 / #4.");
  const missing = issue("Enable filter", "Depends on #2, 3.");
  const valid = issue("Other work", "Depends on #2, #3 and #4.");
  await tick();
  for (const entry of [mixed, missing]) {
    expect(byIssue(entry.number)?.note).toMatch(/invalid dependency list/);
    expect(byIssue(entry.number)?.builderSessionId).toBeNull();
  }
  expect(byIssue(valid.number)?.dependsOn).toEqual([2, 3, 4]);
  mixed.body = "Depends on #2, #3, #4.";
  await tick();
  expect(byIssue(mixed.number)?.dependsOn).toEqual([2, 3, 4]);
});

function closedPrerequisite() {
  const parent = issue("Counter core", "Core");
  const pr = env.gh.openPr({ sessionId: null, title: parent.title, files: ["core.ts"] });
  pr.ref.state = "merged";
  pr.linkedIssues = [parent.number];
  env.gh.closeIssue(parent.number);
  const row = env.factory.data.createItem({
    projectId: env.project.id,
    workKey: `issue:${parent.number}`,
    source: "issue",
    title: parent.title,
    summary: "",
    trust: "trusted",
    stage: "merged",
    issue: parent,
    pr: pr.ref,
  });
  const successor = issue("Counter history", `Depends on #${parent.number}`);
  return { parent, row, successor };
}

it.each([
  { hasChild: true, ownPr: true },
  { hasChild: true, ownPr: false },
  { hasChild: false, ownPr: true },
])(
  "cold start with closed prerequisite, continuation=$hasChild, own PR=$ownPr",
  async ({ hasChild, ownPr }) => {
    env = createFactoryEnv({ limits: { maxConcurrentSessions: 6 } });
    await enable();
    const { parent, row, successor } = closedPrerequisite();
    // closed-issues.ts leaves pr null when another PR resolved this issue.
    if (!ownPr) env.factory.data.updateItem(row.id, (i) => ({ ...i, pr: null }));
    const child = hasChild
      ? issue("Remaining core", `Continuação de #${parent.number}, no épico.`)
      : null;
    env.restart();
    await tick();
    expect(parent.state).toBe("closed");
    if (!child) {
      expect(byIssue(successor.number)?.stage).toBe("building");
      return;
    }
    expect(byIssue(successor.number)?.stage).toBe("backlog");
    expect(item(row.id).epic).toMatchObject({
      partial: true,
      request: "closed",
      children: [child.number],
    });
    expect(env.inbox.find(`factory-epic-${row.id}`)?.status).toBe("open");
    env.restart();
    await tick();
    expect(byIssue(successor.number)?.builderSessionId).toBeNull();
  },
);

function mainPort(runs: Array<[string, string, number?]>) {
  const check_runs = runs.map(([name, conclusion, app = 15368], id) => ({
    id,
    name,
    app: { id: app },
    status: "completed",
    conclusion,
  }));
  const rest = {
    repos: {
      getBranch: async () => ({ data: { commit: { sha: "a".repeat(40) } } }),
      getCombinedStatusForRef: async () => ({ data: { statuses: [], total_count: 0 } }),
    },
    checks: { listForRef: async () => ({ data: { check_runs, total_count: check_runs.length } }) },
  };
  return new GithubFactoryPort({
    githubRepo: () => ({ owner: "acme", repo: "app", defaultBranch: "main" }),
    client: { run: (fn: (o: { rest: typeof rest }) => unknown) => fn({ rest }) },
  } as unknown as GithubService);
}

it("does not dispatch a successor on preview alone when REST main skipped Quality gates", async () => {
  env = createFactoryEnv();
  await enable();
  const { successor } = closedPrerequisite();
  const read = async (gate: string, preview: string) =>
    mainPort([
      ["Quality gates", gate],
      ["Preview", preview],
    ]).mainHead(env.project.id);
  env.gh.main = await read("skipped", "success");
  await tick();
  expect(byIssue(successor.number)?.stage).toBe("backlog");
  expect(env.gh.main.checks).toBe("pending");
  env.gh.main = await read("success", "skipped");
  expect(env.gh.main.checks).toBe("success");
  await tick();
  expect(byIssue(successor.number)?.stage).toBe("building");
});

it("only accepts a matching successful replacement for a skipped quality gate on main", async () => {
  const checks = async (app: number) =>
    (
      await mainPort([
        ["Quality gates", "skipped"],
        ["Quality gates", "success", app],
      ]).mainHead("p")
    ).checks;
  expect(await checks(15368)).toBe("success");
  expect(await checks(999)).toBe("pending");
});

it("keeps main pending when a preview or an older gate succeeded before the skip", async () => {
  for (const name of ["Preview", "Quality gates"]) {
    const head = await mainPort([
      [name, "success"],
      ["Quality gates", "skipped"],
    ]).mainHead("p");
    expect(head.checks).toBe("pending");
  }
});
