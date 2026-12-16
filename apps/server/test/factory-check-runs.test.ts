import { expect, it } from "vitest";
import { withoutSupersededCancellations } from "../src/services/factory/check-runs";

const run = (id: number, conclusion: string | null, app = 1, name = "Quality gates") => ({
  id,
  name,
  conclusion,
  app: { id: app },
});

it("drops an older cancellation when its own check is rerun on the same commit", () => {
  for (const conclusion of [null, "success", "failure"]) {
    const rerun = run(2, conclusion);
    expect(withoutSupersededCancellations([rerun, run(1, "cancelled")])).toEqual([rerun]);
  }
});

it("does not hide a current cancellation or failures from another context", () => {
  const runs = [
    run(1, "success"),
    run(2, "cancelled"),
    run(3, "success", 2),
    run(4, "success", 1, "Another check"),
    run(5, "failure"),
    run(6, "cancelled"),
  ];
  expect(withoutSupersededCancellations(runs.slice(0, 4))).toEqual(runs.slice(0, 4));
  expect(withoutSupersededCancellations(runs)).toEqual(runs.filter((r) => r.id !== 2));
});
