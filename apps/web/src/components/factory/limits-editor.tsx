import type { FactoryLimits, FactoryTuning } from "@codeden/contracts";
import { useId, useState } from "react";
import { NumberField } from "@/components/common/number-field";
import { Textarea } from "@/components/ui/textarea";
import { useTranslation } from "@/lib/i18n";
import type { AgentsDraft } from "./agents-tuning";
import { DailyBudgetRow } from "./budget-fields";
import { AdvancedSettings } from "./limits-advanced";
import type { ReviewDraft } from "./review-tuning";
import type { ScoutDraft } from "./scout-tuning";
import { AdvancedToggle, FactoryGroup, FactoryRow, SwitchRow } from "./settings-rows";
import { SpotCheckField } from "./spot-check-tuning";

/**
 * The tuning knobs the editor exposes. It saves them as a patch, so the rest (review areas, the
 * idle grace) keep their saved values.
 */
export type TuningDraft = AgentsDraft &
  ScoutDraft &
  ReviewDraft &
  Pick<
    FactoryTuning,
    | "requireCi"
    | "maxChangedLines"
    | "maxChangedFiles"
    | "auditCommand"
    | "watchTimeoutMin"
    | "maxOpenPrs"
    | "learnFromReviews"
    | "specApproval"
    | "spotCheckPercent"
  >;

/** The editable tuning knobs of a saved tuning. */
export function tuningDraft(t: FactoryTuning): TuningDraft {
  return {
    maxOpenPrs: t.maxOpenPrs,
    requireCi: t.requireCi,
    maxChangedLines: t.maxChangedLines,
    maxChangedFiles: t.maxChangedFiles,
    auditCommand: t.auditCommand,
    reviews: t.reviews,
    maxReviewRounds: t.maxReviewRounds,
    maxFixAttempts: t.maxFixAttempts,
    watchTimeoutMin: t.watchTimeoutMin,
    learnFromReviews: t.learnFromReviews,
    specApproval: t.specApproval,
    spotCheckPercent: t.spotCheckPercent,
    minBacklog: t.minBacklog,
    discoveryIntervalMin: t.discoveryIntervalMin,
    discoveryPerRound: t.discoveryPerRound,
    maxIssuesPerRound: t.maxIssuesPerRound,
    scoutProvider: t.scoutProvider,
    scoutModel: t.scoutModel,
    scoutSpeed: t.scoutSpeed,
    builderProvider: t.builderProvider,
    builderModel: t.builderModel,
    builderSpeed: t.builderSpeed,
    builderEffort: t.builderEffort,
    docsBuilderProvider: t.docsBuilderProvider,
    docsBuilderModel: t.docsBuilderModel,
    docsBuilderSpeed: t.docsBuilderSpeed,
    docsBuilderEffort: t.docsBuilderEffort,
    reviewerProvider: t.reviewerProvider,
    reviewerModel: t.reviewerModel,
    reviewerSpeed: t.reviewerSpeed,
    reviewerEffort: t.reviewerEffort,
    reviewerFallback: t.reviewerFallback,
  };
}

/** One GitHub login per line (a leading @ is fine), as the limits store them. */
export function parseLogins(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,]+/)
        .map((l) => l.trim().replace(/^@/, ""))
        .filter((l) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})(?:\[bot\])?$/.test(l)),
    ),
  ];
}

/** True when the limits carry the daily budget factory modes require. */
export function hasBudget(limits: FactoryLimits): boolean {
  return Boolean(limits.dailyBudget.usd || limits.dailyBudget.tokens);
}

/** The props every part of the factory settings shares. */
export interface LimitsProps {
  limits: FactoryLimits;
  onChange: (l: FactoryLimits) => void;
  tuning?: TuningDraft;
  onTuningChange?: (t: TuningDraft) => void;
  /** Show the dark factory's scout limits. */
  dark?: boolean;
  /** The project, so the agent pickers list its own models where a provider has them. */
  projectId?: string;
}

/**
 * Factory settings (§10.1), enforced by the server rather than left to agents, in plain groups:
 * the basics most projects change (the daily budget, agents at once, auto-merge, spec approval
 * and trusted authors), the safety limits, and behind "Advanced settings" the rest: spending
 * details, merging, merge checks and reviews, the agents and, for a dark factory, the scout.
 */
export function LimitsEditor({
  limits,
  onChange,
  tuning,
  onTuningChange,
  githubLogin,
  dark = false,
  projectId,
}: LimitsProps & {
  /** The account CodeDen uses on GitHub (always trusted), when known. */
  githubLogin?: string | null;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [authors, setAuthors] = useState(() => limits.trustedAuthors.join("\n"));
  const [advanced, setAdvanced] = useState(false);
  return (
    <div className="space-y-5" data-testid="limits-editor">
      <FactoryGroup title={t("tuning.basics")} description={t("tuning.basicsHelp")}>
        <DailyBudgetRow limits={limits} onChange={onChange} />
        <FactoryRow
          label={t("factory.limits.agentsAtOnce")}
          htmlFor={`${id}-conc`}
          help={t("tuning.agentsHelp")}
          hint={t("tuning.agentsHint")}
        >
          <NumberField
            id={`${id}-conc`}
            min={1}
            value={limits.maxConcurrentSessions}
            onChange={(maxConcurrentSessions) => onChange({ ...limits, maxConcurrentSessions })}
            className="h-8 text-[13px]"
          />
        </FactoryRow>
        <SwitchRow
          label={t("factory.limits.autoMergeAria")}
          help={limits.autoMerge ? t("tuning.autoMergeOn") : t("tuning.autoMergeOff")}
          hint={t("tuning.autoMergeHint")}
          checked={limits.autoMerge}
          onChange={(autoMerge) => onChange({ ...limits, autoMerge })}
        />
        {!dark && tuning && onTuningChange && (
          <SwitchRow
            label={t("factory.limits.specApproval")}
            help={t("tuning.specApprovalShort")}
            hint={t("factory.limits.specApprovalHelp")}
            checked={tuning.specApproval}
            onChange={(specApproval) => onTuningChange({ ...tuning, specApproval })}
          />
        )}
        <FactoryRow
          label={t("factory.limits.trusted")}
          htmlFor={`${id}-authors`}
          help={
            githubLogin
              ? t("tuning.trustedHelpLogin", { login: githubLogin })
              : t("tuning.trustedHelp")
          }
          hint={t("tuning.trustedHint")}
          stacked
        >
          <Textarea
            id={`${id}-authors`}
            value={authors}
            placeholder={"octocat\nmy-teammate"}
            onChange={(e) => {
              setAuthors(e.target.value);
              onChange({ ...limits, trustedAuthors: parseLogins(e.target.value) });
            }}
            className="min-h-14 font-mono text-[12.5px]"
          />
        </FactoryRow>
      </FactoryGroup>

      <FactoryGroup title={t("tuning.safety")} description={t("tuning.safetyHelp")}>
        <FactoryRow
          label={t("factory.limits.protectedPaths")}
          htmlFor={`${id}-paths`}
          help={t("tuning.protectedPathsShort")}
          hint={t("tuning.protectedPathsHint")}
          stacked
        >
          <Textarea
            id={`${id}-paths`}
            value={limits.protectedPaths.join("\n")}
            placeholder={"**/auth/**\ninfra/**"}
            onChange={(e) =>
              onChange({
                ...limits,
                protectedPaths: e.target.value
                  .split("\n")
                  .map((l) => l.trim())
                  .filter(Boolean),
              })
            }
            className="min-h-14 font-mono text-[12.5px]"
          />
        </FactoryRow>
        <SwitchRow
          label={t("factory.limits.allowDeploys")}
          help={t("tuning.allowDeploysHelp")}
          checked={limits.allowDeploys}
          onChange={(allowDeploys) => onChange({ ...limits, allowDeploys })}
        />
        <FactoryRow
          label={t("tuning.pauseAfter")}
          htmlFor={`${id}-fails`}
          help={t("tuning.pauseAfterHelp")}
          hint={t("tuning.pauseAfterHint")}
        >
          <NumberField
            id={`${id}-fails`}
            min={1}
            value={limits.pauseAfterConsecutiveFailures}
            onChange={(pauseAfterConsecutiveFailures) =>
              onChange({ ...limits, pauseAfterConsecutiveFailures })
            }
            className="h-8 text-[13px]"
          />
        </FactoryRow>
        {limits.autoMerge && (
          <FactoryRow
            label={t("tuning.mergesPerDay")}
            htmlFor={`${id}-merges`}
            help={t("tuning.mergesPerDayHelp")}
          >
            <NumberField
              id={`${id}-merges`}
              min={0}
              value={limits.maxMergesPerDay}
              onChange={(maxMergesPerDay) => onChange({ ...limits, maxMergesPerDay })}
              className="h-8 text-[13px]"
            />
          </FactoryRow>
        )}
        {limits.autoMerge && tuning && onTuningChange && (
          <SpotCheckField
            value={tuning.spotCheckPercent}
            dark={dark}
            onChange={(spotCheckPercent) => onTuningChange({ ...tuning, spotCheckPercent })}
          />
        )}
      </FactoryGroup>

      <div className="space-y-5">
        <AdvancedToggle
          open={advanced}
          onToggle={setAdvanced}
          summary={dark ? t("tuning.advancedSummaryDark") : t("tuning.advancedSummary")}
        />
        {advanced && (
          <AdvancedSettings
            limits={limits}
            onChange={onChange}
            tuning={tuning}
            onTuningChange={onTuningChange}
            dark={dark}
            projectId={projectId}
          />
        )}
      </div>
    </div>
  );
}
