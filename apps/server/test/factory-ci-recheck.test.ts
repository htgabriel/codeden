import { afterEach, expect, it } from "vitest";
import { createFactoryEnv, type FactoryEnv } from "./support/factory-env";
import { factorySteps } from "./support/factory-steps";

let env: FactoryEnv;
afterEach(() => env?.close());
const { item, tick, enable, verifying, review, readAgainSoon } = factorySteps(() => env);

it("restarts review once when the only failed check becomes green on the same head", async () => {
  env = createFactoryEnv();
  await enable("dark_factory");
  const { id, pr } = await verifying();
  await review(id);
  await env.setStatus(item(id).reviewerSessionId as string, "idle");
  const at = new Date().toISOString();
  env.factory.data.updateItem(id, (i) => ({
    ...i,
    stage: "failed",
    failureKind: "checks",
    finishedAt: at,
    checks: i.checks.map((c) =>
      c.name === "ci" ? { ...c, state: "fail", detail: "CI failed: Quality gates" } : c,
    ),
  }));
  readAgainSoon(id);
  await tick();
  expect(item(id)).toMatchObject({ stage: "verifying", review: null });
  expect(item(id).pr?.number).toBe(pr.ref.number);
  expect(env.gh.merges).toEqual([]);
});
