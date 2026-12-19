import type { FactoryTuning } from "@codeden/contracts";
import { useId } from "react";
import { NumberField } from "@/components/common/number-field";
import { i18n, useTranslation } from "@/lib/i18n";
import { AgentPicker } from "./agents-tuning";
import { reviewAreasHelp } from "./meta";
import { FactoryGroup, FactoryRow } from "./settings-rows";

/** The scout's knobs (dark factory). */
export type ScoutDraft = Pick<
  FactoryTuning,
  | "minBacklog"
  | "discoveryIntervalMin"
  | "discoveryPerRound"
  | "maxIssuesPerRound"
  | "scoutProvider"
  | "scoutModel"
  | "scoutSpeed"
>;

/** What the backlog threshold means, for its hint and the scout's description. */
export function backlogHelp(minBacklog: number): string {
  return minBacklog === 0
    ? i18n.t("factory.scoutTuning.backlogOff")
    : i18n.t("tuning.scout.backlogOn", { low: queueLow(minBacklog) });
}

/** "fewer than 3 issues wait", or "no issue waits" for a threshold of 1. */
function queueLow(minBacklog: number): string {
  return minBacklog === 1
    ? i18n.t("factory.scoutTuning.noneWaits")
    : i18n.t("factory.scoutTuning.fewerWait", { n: minBacklog });
}

/** The dark factory's scout limits in the factory settings. */
export function ScoutTuning<T extends ScoutDraft>({
  tuning,
  onChange,
  projectId,
}: {
  tuning: T;
  onChange: (t: T) => void;
  /** The project: providers with per-project models list its own. */
  projectId?: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <FactoryGroup
      title={t("factory.badge.scout")}
      description={t("tuning.scout.description")}
      testId="scout-tuning"
    >
      <FactoryRow
        label={t("tuning.scout.lookWhen")}
        htmlFor={`${id}-backlog`}
        help={
          tuning.minBacklog === 0
            ? t("tuning.scout.lookOff")
            : t("tuning.scout.lookHelp", { count: tuning.minBacklog })
        }
        hint={backlogHelp(tuning.minBacklog)}
      >
        <NumberField
          id={`${id}-backlog`}
          min={0}
          value={tuning.minBacklog}
          onChange={(minBacklog) => onChange({ ...tuning, minBacklog })}
          className="h-8 text-[13px]"
        />
      </FactoryRow>
      <FactoryRow
        label={t("tuning.scout.interval")}
        htmlFor={`${id}-every`}
        help={t("tuning.scout.intervalHelp")}
        hint={t("tuning.scout.intervalHint", {
          rest:
            tuning.minBacklog === 0
              ? t("tuning.scout.intervalOff")
              : t("tuning.scout.intervalWaits", { low: queueLow(tuning.minBacklog) }),
        })}
      >
        <NumberField
          id={`${id}-every`}
          min={1}
          value={Math.round(tuning.discoveryIntervalMin / 60)}
          onChange={(hours) => onChange({ ...tuning, discoveryIntervalMin: hours * 60 })}
          className="h-8 text-[13px]"
        />
      </FactoryRow>
      <FactoryRow
        label={t("factory.scoutTuning.issues")}
        htmlFor={`${id}-issues`}
        help={t("tuning.scout.issuesHelp")}
        hint={t("factory.scoutTuning.issuesHint")}
      >
        <NumberField
          id={`${id}-issues`}
          min={1}
          value={tuning.maxIssuesPerRound}
          onChange={(maxIssuesPerRound) => onChange({ ...tuning, maxIssuesPerRound })}
          className="h-8 text-[13px]"
        />
      </FactoryRow>
      <FactoryRow
        label={t("factory.scoutTuning.areas")}
        htmlFor={`${id}-areas`}
        help={t("tuning.scout.areasHelp")}
        hint={reviewAreasHelp()}
      >
        <NumberField
          id={`${id}-areas`}
          min={0}
          max={8}
          value={tuning.discoveryPerRound}
          onChange={(discoveryPerRound) => onChange({ ...tuning, discoveryPerRound })}
          className="h-8 text-[13px]"
        />
      </FactoryRow>
      <AgentPicker
        label={t("tuning.scout.agent")}
        help={t("tuning.scout.agentHelp")}
        hint={t("factory.scoutTuning.agentHint")}
        projectId={projectId}
        autoDescription={t("tuning.autoProvider")}
        provider={tuning.scoutProvider}
        model={tuning.scoutModel}
        speed={tuning.scoutSpeed}
        meanwhile={t("factory.scoutTuning.agentMeanwhile")}
        onChange={(scoutProvider, scoutModel, _effort, scoutSpeed) =>
          onChange({ ...tuning, scoutProvider, scoutModel, scoutSpeed })
        }
      />
    </FactoryGroup>
  );
}
