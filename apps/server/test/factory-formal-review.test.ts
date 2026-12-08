import { afterEach, expect, it, vi } from "vitest";
import { createFactoryEnv, type FactoryEnv } from "./support/factory-env";
import { factorySteps } from "./support/factory-steps";

let env: FactoryEnv;
afterEach(() => env?.close());
const { item, tick, enable, verifying, review, backlogItem, openPr, readAgainSoon } = factorySteps(() => env);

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
