import { afterEach, expect, it, vi } from "vitest";
import { createFactoryEnv, type FactoryEnv } from "./support/factory-env";
import { factorySteps } from "./support/factory-steps";

let env: FactoryEnv;
afterEach(() => env?.close());
const { item, tick, enable, verifying, review, backlogItem, openPr, readAgainSoon } = factorySteps(
  () => env,
);

it("never asks GitHub to merge when the formal review did not publish", async () => {
  env = createFactoryEnv();
  const confirm = vi.fn().mockRejectedValueOnce(new Error("Review permission missing"));
  Object.assign(env.gh, { formalReviewRequired: () => true, confirmFormalReview: confirm });
  await enable();
  const { id, pr } = await verifying("success");
  review(id);
  await tick();
  expect(env.gh.merges).toEqual([]);
  expect(item(id).stage).toBe("verifying");
  expect(confirm).toHaveBeenCalledWith(
    env.project.id,
    pr.ref.number,
    pr.headSha,
    expect.objectContaining({ verdict: "approve" }),
  );
});

it("continues to merge the PR behind a failed publication, without rerunning its Opus review", async () => {
  env = createFactoryEnv({ limits: { mergePolicy: "strict" } });
  await enable();
  const first = await verifying("success", "First PR", 3);
  const second = await verifying("success", "Second PR", 4);
  const confirm = vi.fn(async (_project: string, number: number) => {
    if (number === first.pr.ref.number) throw new Error("Review service temporarily unavailable");
  });
  Object.assign(env.gh, { formalReviewRequired: () => true, confirmFormalReview: confirm });
  await review(first.id);
  await review(second.id);
  const reviewer = item(first.id).reviewerSessionId;
  await tick();
  expect(env.gh.merges.map((m) => m.number)).toEqual([second.pr.ref.number]);
  expect(item(first.id).reviewerSessionId).toBe(reviewer);
  expect(item(first.id).review?.verdict).toBe("approve");
});

it("publishes an approval while only CI is pending, without advancing to merge", async () => {
  env = createFactoryEnv();
  const confirm = vi.fn().mockResolvedValue(undefined);
  Object.assign(env.gh, { formalReviewRequired: () => true, confirmFormalReview: confirm });
  await enable();
  const { id, pr } = await verifying("pending");
  review(id);
  await tick();
  expect(confirm).toHaveBeenCalledWith(
    env.project.id,
    pr.ref.number,
    pr.headSha,
    expect.objectContaining({ verdict: "approve" }),
  );
  expect(item(id).note).toBe("GitHub review published; waiting for CI");
  expect(env.gh.merges).toEqual([]);
  await tick();
  expect(confirm).toHaveBeenCalledTimes(1);
});

it("does not publish approval while a non-CI gate is failing", async () => {
  env = createFactoryEnv();
  const confirm = vi.fn().mockResolvedValue(undefined);
  Object.assign(env.gh, { formalReviewRequired: () => true, confirmFormalReview: confirm });
  await enable();
  const { id } = await verifying("pending");
  review(id, {
    verdict: "approve",
    summary: "The implementation is correct but tests are inadequate",
    vision: { aligned: true },
    tests: { adequate: false },
    security: { concerns: [] },
  });
  await tick();
  expect(confirm).not.toHaveBeenCalled();
  expect(env.gh.merges).toEqual([]);
});

it("publishes an exact-head review for a protected change but leaves the merge manual", async () => {
  env = createFactoryEnv({ limits: { protectedPaths: ["src/counter.ts"] } });
  const confirm = vi.fn(async () => {});
  Object.assign(env.gh, { formalReviewRequired: () => true, confirmFormalReview: confirm });
  await enable();
  const { id, pr } = await verifying("pending");
  expect(item(id).reviewerSessionId).toBeNull();
  pr.checks = "success";
  await tick();
  expect(item(id).reviewerSessionId).not.toBeNull();
  await review(id);
  await tick();
  expect(confirm).toHaveBeenCalledWith(
    env.project.id,
    pr.ref.number,
    pr.headSha,
    expect.objectContaining({ verdict: "approve" }),
  );
  expect(item(id)).toMatchObject({ stage: "escalated" });
  expect(item(id).checks.find((c) => c.name === "protected_paths")?.state).toBe("fail");
  expect(env.gh.merges).toEqual([]);
});

it("recovers an already-escalated protected PR once when CI is green", async () => {
  env = createFactoryEnv({ limits: { protectedPaths: ["src/counter.ts"] } });
  await enable();
  const { id } = backlogItem();
  await tick();
  const { pr } = await openPr(id);
  await tick();
  expect(item(id).stage).toBe("escalated");
  const confirm = vi.fn(async () => {});
  Object.assign(env.gh, { formalReviewRequired: () => true, confirmFormalReview: confirm });
  readAgainSoon(id);
  await tick();
  expect(item(id)).toMatchObject({ stage: "verifying", pr: { number: pr.ref.number } });
  await tick();
  await review(id);
  await tick();
  expect(item(id).stage).toBe("escalated");
  readAgainSoon(id);
  await tick();
  expect(item(id).stage).toBe("escalated");
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(env.gh.merges).toEqual([]);
});

it("waits on the exact unresolved GitHub thread without re-running review, then merges after it is resolved", async () => {
  env = createFactoryEnv();
  const confirm = vi.fn(async () => {});
  const readThreads = vi.fn().mockResolvedValue([
    {
      path: "docs/agents/identidade.md",
      line: 11,
      url: "https://github.com/htgabriel/FutJa/pull/1437#discussion_r4852501060",
    },
  ]);
  Object.assign(env.gh, {
    formalReviewRequired: () => true,
    confirmFormalReview: confirm,
    unresolvedReviewThreads: readThreads,
  });
  await enable();
  const { id, pr } = await verifying("success");
  await review(id);
  const reviewer = item(id).reviewerSessionId;
  await tick();
  expect(env.gh.merges).toEqual([]);
  expect(item(id).note).toContain("discussion_r4852501060");
  expect(item(id).reviewerSessionId).toBe(reviewer);
  readThreads.mockResolvedValue([]);
  await tick();
  expect(env.gh.merges.map((merge) => merge.number)).toEqual([pr.ref.number]);
});

it("does not announce a manual merge ready when the GitHub thread read is unavailable", async () => {
  env = createFactoryEnv();
  const readThreads = vi.fn().mockRejectedValue(new Error("network"));
  Object.assign(env.gh, {
    formalReviewRequired: () => true,
    confirmFormalReview: vi.fn(async () => {}),
    unresolvedReviewThreads: readThreads,
  });
  await enable("software_factory", { autoMerge: false });
  const { id } = await verifying("success");
  await review(id);
  await tick();
  expect(item(id).note).toContain("Could not verify GitHub review conversations");
  expect(item(id).nudges.ready).toBeUndefined();
  readThreads.mockResolvedValue([]);
  await tick();
  expect(item(id).note).toContain("Ready to merge");
});

it("waits after a green rollup when required CI did not actually succeed on this SHA", async () => {
  env = createFactoryEnv();
  const confirm = vi.fn(async () => {});
  const ci = vi.fn().mockResolvedValue("Required GitHub CI has not succeeded: Quality gates");
  Object.assign(env.gh, {
    formalReviewRequired: () => true,
    confirmFormalReview: confirm,
    requiredCiBlocker: ci,
  });
  await enable("software_factory", { autoMerge: false });
  const { id, pr } = await verifying("success");
  await review(id);
  await tick();
  expect(item(id).nudges.ready).toBeUndefined();
  expect(item(id).note).toContain("Quality gates");
  expect(ci).toHaveBeenCalledWith(env.project.id, pr.ref.number, pr.headSha);
  ci.mockResolvedValue(null);
  await tick();
  expect(item(id).note).toContain("Ready to merge");
});

it("shows ready in neither panel nor Inbox until the last conversation really clears", async () => {
  env = createFactoryEnv();
  const readThreads = vi.fn().mockResolvedValue([
    { path: "src/counter.ts", line: 11, url: "https://github.com/acme/app/pull/1#discussion_r111" },
    { path: "src/counter.ts", line: 20, url: "https://github.com/acme/app/pull/1#discussion_r112" },
  ]);
  Object.assign(env.gh, {
    formalReviewRequired: () => true,
    confirmFormalReview: vi.fn(async () => {}),
    requiredCiBlocker: vi.fn().mockResolvedValue(null),
    unresolvedReviewThreads: readThreads,
  });
  await enable("software_factory", { autoMerge: false });
  const { id } = await verifying("success");
  await review(id);
  await tick();
  const status = () => env.factory.status(env.project.id);
  const inbox = () => env.inbox.find(`inbox:factory-ready:${id}`);
  expect((await status()).inProgress.find((work) => work.id === id)).toMatchObject({
    readyForManualMerge: false,
    note: expect.stringContaining("2 unresolved"),
  });
  expect((await status()).pullRequests.find((pr) => pr.itemId === id)?.state).toBe("checking");
  expect(inbox()?.status).not.toBe("open");

  readThreads.mockResolvedValue([]);
  await tick();
  expect((await status()).inProgress.find((work) => work.id === id)?.readyForManualMerge).toBe(
    true,
  );
  expect((await status()).pullRequests.find((pr) => pr.itemId === id)?.state).toBe(
    "waiting_for_you",
  );
  expect(inbox()?.status).toBe("open");
});
