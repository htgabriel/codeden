import { afterEach, expect, it, vi } from "vitest";
import { createFactoryEnv, type FactoryEnv } from "./support/factory-env";
import { factorySteps } from "./support/factory-steps";

let env: FactoryEnv;
afterEach(() => env?.close());
const { item, tick, enable, verifying, review } = factorySteps(() => env);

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
