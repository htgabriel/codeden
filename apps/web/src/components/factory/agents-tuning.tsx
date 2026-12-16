import type {
  FactoryTuning,
  ModelSpeed,
  ProviderInfo,
  ReasoningEffort,
  ReviewerFallback,
  SetupCheck,
} from "@codeden/contracts";
import { type ReactNode, useId } from "react";
import { DEFAULT_MODEL_ID } from "@/components/composer/model-picker/alias";
import { PickerFooterChoice } from "@/components/composer/model-picker/footer";
import {
  lowerFirst,
  providerAvailability,
  TOO_OLD,
} from "@/components/composer/model-picker/logic";
import { ModelPicker } from "@/components/composer/model-picker/model-picker";
import { useTranslation } from "@/lib/i18n";
import { useSetupStatus, useSnapshotData } from "@/lib/queries";
import { FactoryGroup, FactoryRow, SELECT } from "./settings-rows";

/** The factory's agent knobs: who builds and who reviews, on which model and effort. */
export type AgentsDraft = Pick<
  FactoryTuning,
  | "builderProvider"
  | "builderModel"
  | "builderEffort"
  | "builderSpeed"
  | "docsBuilderProvider"
  | "docsBuilderModel"
  | "docsBuilderEffort"
  | "docsBuilderSpeed"
  | "reviewerProvider"
  | "reviewerModel"
  | "reviewerEffort"
  | "reviewerSpeed"
  | "reviewerFallback"
>;

const FALLBACKS: readonly ReviewerFallback[] = ["builder", "any", "wait"];

/**
 * Builder, docs builder and reviewer provider, model and reasoning effort (§10.1), from the
 * runner's provider list, each in the same picker as a session's. `Automatic` keeps the defaults:
 * builders on the project's provider, reviewers on a different provider from the builder's;
 * docs build like everything else until a docs builder is chosen. Providers that can't run (from
 * the setup checks) say why, and choosing one says what happens until it can.
 */
export function AgentsTuning({
  value,
  onChange,
  projectId,
}: {
  value: AgentsDraft;
  onChange: (next: AgentsDraft) => void;
  /** The project: providers with per-project models list its own. */
  projectId?: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  // How a chosen effort behaves, for the roles that have one.
  const effort = t("tuning.agents.effortNote");
  return (
    <FactoryGroup
      title={t("factory.agents.title")}
      description={t("tuning.agents.description")}
      testId="agents-tuning"
    >
      <AgentPicker
        label={t("factory.agents.builder")}
        help={t("tuning.agents.builderHelp")}
        hint={t("tuning.agents.builderHint", { effort })}
        projectId={projectId}
        provider={value.builderProvider}
        model={value.builderModel}
        effort={value.builderEffort}
        speed={value.builderSpeed}
        autoDescription={t("tuning.agents.builderAuto")}
        meanwhile={t("factory.agents.builderMeanwhile")}
        onChange={(builderProvider, builderModel, builderEffort, builderSpeed) =>
          onChange({ ...value, builderProvider, builderModel, builderEffort, builderSpeed })
        }
      />
      <AgentPicker
        label={t("factory.agents.docsBuilder")}
        help={t("tuning.agents.docsHelp")}
        hint={t("tuning.agents.docsHint", { effort })}
        projectId={projectId}
        provider={value.docsBuilderProvider ?? ""}
        model={value.docsBuilderModel}
        effort={value.docsBuilderEffort}
        speed={value.docsBuilderSpeed}
        autoValue=""
        autoLabel={t("tuning.agents.sameAsBuilder")}
        autoDescription={t("tuning.agents.sameAsBuilder")}
        meanwhile={t("factory.agents.docsMeanwhile")}
        onChange={(provider, docsBuilderModel, docsBuilderEffort, docsBuilderSpeed) =>
          onChange({
            ...value,
            docsBuilderProvider: provider || null,
            docsBuilderModel,
            docsBuilderEffort,
            docsBuilderSpeed,
          })
        }
      />
      <AgentPicker
        label={t("factory.agents.reviewer")}
        help={t("tuning.agents.reviewerHelp")}
        hint={t("tuning.agents.reviewerHint", { effort })}
        projectId={projectId}
        provider={value.reviewerProvider}
        model={value.reviewerModel}
        effort={value.reviewerEffort}
        speed={value.reviewerSpeed}
        autoDescription={t("tuning.agents.reviewerAuto")}
        meanwhile={t(`factory.agents.meanwhile.${value.reviewerFallback}`)}
        onChange={(reviewerProvider, reviewerModel, reviewerEffort, reviewerSpeed) =>
          onChange({ ...value, reviewerProvider, reviewerModel, reviewerEffort, reviewerSpeed })
        }
      />
      <FactoryRow
        label={t("tuning.agents.fallbackLabel")}
        htmlFor={`${id}-fb`}
        help={t("tuning.agents.fallbackHelp")}
        hint={t("factory.agents.fallbackHint")}
      >
        <select
          id={`${id}-fb`}
          className={SELECT}
          value={value.reviewerFallback}
          onChange={(e) =>
            onChange({ ...value, reviewerFallback: e.target.value as ReviewerFallback })
          }
        >
          {FALLBACKS.map((f) => (
            <option key={f} value={f}>
              {t(`factory.agents.fallback.${f}`)}
            </option>
          ))}
        </select>
      </FactoryRow>
    </FactoryGroup>
  );
}

/**
 * One agent role as a settings row with the session model picker: provider, model and, with
 * `effort`, reasoning effort in one control. `autoValue` (the role's default, "auto" or "") shows
 * as the picker's placeholder and is chosen again from its footer. A chosen provider that can't
 * run says why under the row, and what happens until it can.
 */
export function AgentPicker({
  label,
  help,
  hint,
  projectId,
  provider,
  model,
  effort,
  speed,
  autoValue = "auto",
  autoLabel,
  autoDescription,
  meanwhile,
  onChange,
}: {
  label: string;
  help?: string;
  hint?: string;
  projectId?: string;
  provider: string;
  model: string | null;
  /** The reasoning effort (null: the model's default); left out, the picker offers none. */
  effort?: ReasoningEffort | null;
  speed?: ModelSpeed | null;
  /** The provider value that keeps the default ("auto"). */
  autoValue?: string;
  /** The picker's text while the default is chosen. */
  autoLabel?: string;
  /** The footer choice that goes back to the default. */
  autoDescription: string;
  /** What happens while the chosen provider can't run, e.g. "reviews wait". */
  meanwhile: string;
  onChange: (
    provider: string,
    model: string | null,
    effort: ReasoningEffort | null,
    speed: ModelSpeed | null,
  ) => void;
}) {
  const { t } = useTranslation();
  const providers = useSnapshotData((s) => s.runner.providers, []);
  const checks = useSetupStatus({ staleTime: 60_000 }).data?.checks;
  const chosen = providers.find((p) => p.id === provider);
  const auto = provider === autoValue;
  return (
    <FactoryRow
      label={label}
      help={help}
      hint={hint}
      fit
      note={<ProviderNote provider={chosen} checks={checks} meanwhile={meanwhile} />}
    >
      <ModelPicker
        providers={providers}
        projectId={projectId}
        align="end"
        effort={effort !== undefined}
        placeholder={autoLabel ?? t("factory.agents.automatic")}
        value={auto ? null : { provider, model, effort: effort ?? null, speed: speed ?? null }}
        onChange={(next) =>
          onChange(
            next.provider,
            next.model === DEFAULT_MODEL_ID ? null : next.model,
            effort === undefined ? null : next.effort,
            next.speed ?? null,
          )
        }
        footer={(close) => (
          <PickerFooterChoice
            active={auto}
            onClick={() => {
              onChange(autoValue, null, null, null);
              close();
            }}
          >
            {autoDescription}
          </PickerFooterChoice>
        )}
      />
    </FactoryRow>
  );
}

/** Why a chosen provider can't run, and what happens until it can; nothing when it can. */
function ProviderNote({
  provider,
  checks,
  meanwhile,
}: {
  provider: ProviderInfo | undefined;
  checks: readonly SetupCheck[] | undefined;
  meanwhile: string;
}): ReactNode {
  const { t } = useTranslation();
  const availability = provider ? providerAvailability(provider.id, checks) : null;
  if (!provider || !availability || availability.ready) return null;
  // A CLI too old says which version it needs: "Antigravity CLI 1.5.20 is too old (needs 1.5.30+)".
  const why =
    availability.reason === TOO_OLD && availability.detail
      ? availability.detail
      : `${provider.displayName}: ${lowerFirst(availability.reason ?? t("factory.agents.notReady"))}`;
  return (
    <span className="text-status-waiting">
      {why}
      {availability.command && (
        <>
          {" "}
          {t("factory.agents.runPrefix")}{" "}
          <code className="rounded bg-muted px-1 font-mono">{availability.command}</code>)
        </>
      )}
      {t("factory.agents.untilRun", { meanwhile })}
    </span>
  );
}
