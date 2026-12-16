import type { MergePolicy } from "@codeden/contracts";
import { useId } from "react";
import { NumberField } from "@/components/common/number-field";
import { Input } from "@/components/ui/input";
import { useTranslation } from "@/lib/i18n";
import { AgentsTuning } from "./agents-tuning";
import { SpendingGroup } from "./budget-fields";
import type { LimitsProps } from "./limits-editor";
import { wipHelp } from "./meta";
import { ReviewTuning } from "./review-tuning";
import { ScoutTuning } from "./scout-tuning";
import { FactoryGroup, FactoryRow, SELECT, SwitchRow } from "./settings-rows";

/** What each merge policy does with a queued pull request that is behind the default branch. */
const MERGE_POLICY_HINT = {
  fast: "tuning.mergePolicyHint.fast",
  strict: "tuning.mergePolicyHint.strict",
} as const satisfies Record<MergePolicy, string>;

/**
 * The factory settings behind "Advanced settings" (§10.1): spending details, merging, the merge
 * checks and reviews, the agents and, for a dark factory, the scout. Most projects never change
 * these; the defaults are chosen to work.
 */
export function AdvancedSettings({
  limits,
  onChange,
  tuning,
  onTuningChange,
  dark,
  projectId,
}: LimitsProps) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <>
      <SpendingGroup limits={limits} onChange={onChange} />
      {tuning && onTuningChange && (
        <>
          <FactoryGroup title={t("tuning.merging")} testId="merge-check-tuning">
            {limits.autoMerge && (
              <FactoryRow
                label={t("factory.limits.policy")}
                htmlFor={`${id}-policy`}
                help={
                  limits.mergePolicy === "fast"
                    ? t("tuning.policyFastHelp")
                    : t("tuning.policyStrictHelp")
                }
                hint={t(MERGE_POLICY_HINT[limits.mergePolicy])}
              >
                <select
                  id={`${id}-policy`}
                  className={SELECT}
                  value={limits.mergePolicy}
                  onChange={(e) =>
                    onChange({ ...limits, mergePolicy: e.target.value as MergePolicy })
                  }
                >
                  <option value="fast">{t("tuning.fast")}</option>
                  <option value="strict">{t("tuning.strict")}</option>
                </select>
              </FactoryRow>
            )}
            <FactoryRow
              label={t("tuning.openPrs")}
              htmlFor={`${id}-open-prs`}
              help={t("tuning.openPrsHelp")}
              hint={t("tuning.openPrsHint", { wip: wipHelp() })}
            >
              <NumberField
                id={`${id}-open-prs`}
                optional
                min={1}
                value={tuning.maxOpenPrs}
                placeholder={t("tuning.openPrsPlaceholder", { n: limits.maxConcurrentSessions })}
                onChange={(maxOpenPrs) => onTuningChange({ ...tuning, maxOpenPrs })}
                className="h-8 text-[13px]"
              />
            </FactoryRow>
            <SwitchRow
              label={t("tuning.requireCi")}
              help={t("tuning.requireCiHelp")}
              checked={tuning.requireCi}
              onChange={(requireCi) => onTuningChange({ ...tuning, requireCi })}
            />
            {limits.autoMerge && (
              <FactoryRow
                label={t("tuning.watch")}
                htmlFor={`${id}-watch`}
                help={t("tuning.watchHelp")}
                hint={t("factory.limits.watchHint")}
              >
                <NumberField
                  id={`${id}-watch`}
                  min={1}
                  value={tuning.watchTimeoutMin}
                  onChange={(watchTimeoutMin) => onTuningChange({ ...tuning, watchTimeoutMin })}
                  className="h-8 text-[13px]"
                />
              </FactoryRow>
            )}
          </FactoryGroup>

          <FactoryGroup
            title={t("tuning.quality")}
            description={t("tuning.qualityHelp")}
            testId="review-tuning"
          >
            <ReviewTuning value={tuning} onChange={(r) => onTuningChange({ ...tuning, ...r })} />
            <FactoryRow
              label={t("factory.limits.maxLines")}
              htmlFor={`${id}-lines`}
              help={t("tuning.splitHelp")}
              hint={t("tuning.maxLinesHint")}
            >
              <NumberField
                id={`${id}-lines`}
                optional
                min={1}
                value={tuning.maxChangedLines}
                placeholder={t("factory.limits.noLimit")}
                onChange={(maxChangedLines) => onTuningChange({ ...tuning, maxChangedLines })}
                className="h-8 text-[13px]"
              />
            </FactoryRow>
            <FactoryRow
              label={t("factory.limits.maxFiles")}
              htmlFor={`${id}-files`}
              help={t("tuning.splitHelp")}
            >
              <NumberField
                id={`${id}-files`}
                optional
                min={1}
                value={tuning.maxChangedFiles}
                placeholder={t("factory.limits.noLimit")}
                onChange={(maxChangedFiles) => onTuningChange({ ...tuning, maxChangedFiles })}
                className="h-8 text-[13px]"
              />
            </FactoryRow>
            <SwitchRow
              label={t("factory.limits.learn")}
              help={t("tuning.learnShort")}
              hint={t("factory.limits.learnHelp")}
              checked={tuning.learnFromReviews}
              onChange={(learnFromReviews) => onTuningChange({ ...tuning, learnFromReviews })}
            />
            <FactoryRow
              label={t("factory.limits.audit")}
              htmlFor={`${id}-audit`}
              help={t("tuning.auditShort")}
              hint={t("tuning.auditHint")}
            >
              <Input
                id={`${id}-audit`}
                value={tuning.auditCommand ?? ""}
                placeholder="pnpm audit --prod"
                onChange={(e) =>
                  onTuningChange({ ...tuning, auditCommand: e.target.value.trim() || null })
                }
                className="h-8 font-mono text-[12.5px]"
              />
            </FactoryRow>
          </FactoryGroup>

          <AgentsTuning
            value={tuning}
            onChange={(a) => onTuningChange({ ...tuning, ...a })}
            projectId={projectId}
          />
          {dark && <ScoutTuning tuning={tuning} onChange={onTuningChange} projectId={projectId} />}
        </>
      )}
    </>
  );
}
