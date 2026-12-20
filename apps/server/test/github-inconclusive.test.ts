import { expect, it } from "vitest";
import { summarizeChecks } from "../src/services/github/graphql";

const summary = (conclusions: string[], state = "SUCCESS") =>
  summarizeChecks({
    state,
    contexts: {
      nodes: conclusions.map((conclusion, i) => ({
        __typename: "CheckRun",
        conclusion,
        status: "COMPLETED",
        name: i ? "Preview" : "Quality gates",
      })),
    },
  });
it("does not announce a draft's skipped quality job as a passing test", () => {
  expect(summary(["SKIPPED", "SUCCESS"])).toMatchObject({ state: "pending", passed: 1, failed: 0 });
  expect(summary(["SUCCESS", "SKIPPED"])).toMatchObject({ state: "success", passed: 1 });
});
it("separates cancellation from failure without clearing a real failure", () => {
  expect(summary(["CANCELLED"], "FAILURE")).toMatchObject({ state: "pending", failed: 0 });
  expect(summary(["CANCELLED", "FAILURE"], "FAILURE")).toMatchObject({
    state: "failure",
    failed: 1,
  });
});
it("keeps truncated rollups and contradictory successes out of the merge queue", () => {
  expect(summary(["FAILURE"], "SUCCESS").state).toBe("pending");
  const contexts = {
    pageInfo: { hasNextPage: true },
    nodes: [{ __typename: "CheckRun" as const, status: "COMPLETED", conclusion: "CANCELLED" }],
  };
  expect(summarizeChecks({ state: "FAILURE", contexts }).state).toBe("failure");
  expect(
    summarizeChecks({ state: "SUCCESS", contexts: { ...contexts, nodes: [] } }).state,
  ).not.toBe("success");
});
