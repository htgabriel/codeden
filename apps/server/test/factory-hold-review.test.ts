import { afterEach, beforeEach, expect, it } from "vitest";
import { githubIssues } from "../src/db/schema-github";
import { inspectHold, ownsLabel } from "../src/mcp/tools/factory/hold-evidence";
import type { AppServices } from "../src/services/container";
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
    const args = preview?.confirmation.requiredArguments;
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
