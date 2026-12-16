import type { StepDurations, TimedStep, WorkType } from "@codeden/contracts";
import { shortDuration } from "@/components/factory-view/view-stats";
import { i18n } from "@/lib/i18n";
import { stepLabel, textMap } from "./meta";

/**
 * Time per step as the factory panel and the item page show it (§10.1): each step's name in its
 * pipeline, what it covers, and its durations.
 */

/** A step's name in a pipeline, as the pipeline diagram names it. */
export function timeStepLabel(step: TimedStep, type: WorkType | null): string {
  switch (step) {
    case "revise":
      return i18n.t("tuning.steps.revise");
    case "checks":
      return i18n.t("tuning.steps.checks");
    // The diagram calls the docs pipeline's review node "Checks": that is `checks` here.
    case "review":
      return type === "docs" ? i18n.t("tuning.steps.review") : stepLabel("review", type);
    default:
      return stepLabel(step, type);
  }
}

/** What each step's time covers (the row's hover). */
export const TIME_STEP_HELP: Record<TimedStep, string> = textMap(
  ["queued", "reproduce", "analyze", "implement", "review", "revise", "checks", "merge"],
  (k) => i18n.t(`tuning.stepHelp.${k}`),
);

/** "45m", "5h 20m", "2.5d"; "<1m" under a minute, "0m" for none, "—" without items. */
export function stepDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms === 0) return "0m";
  if (ms < 60_000) return "<1m";
  return shortDuration(ms);
}

/** "Total 5h · average 1h 15m · median 50m". */
export function durationsTitle(kind: string, d: StepDurations): string {
  return i18n.t("tuning.durations", {
    kind,
    total: stepDuration(d.totalMs),
    average: stepDuration(d.averageMs),
    median: stepDuration(d.medianMs),
  });
}

/** Share of `max` in percent for a bar (0 when there is nothing to compare with). */
export function barPercent(value: number, max: number): number {
  return max > 0 ? Math.min(100, (value / max) * 100) : 0;
}
