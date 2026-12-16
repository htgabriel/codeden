import type { FactoryLimits } from "@codeden/contracts";
import { useId } from "react";
import { NumberField } from "@/components/common/number-field";
import { useTranslation } from "@/lib/i18n";
import { FactoryGroup, FactoryRow, SwitchRow } from "./settings-rows";

type Budget = FactoryLimits["dailyBudget"];

/** A budget with the amounts left empty removed (none set is no budget). */
function setBudget(budget: Budget, patch: Partial<Budget>): Budget {
  const next = { ...budget, ...patch };
  for (const k of ["usd", "tokens"] as const) if (!next[k]) delete next[k];
  return next;
}

/** The daily budget in USD, which factory modes require (§10.1). */
export function DailyBudgetRow({
  limits,
  onChange,
}: {
  limits: FactoryLimits;
  onChange: (l: FactoryLimits) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <FactoryRow
      label={t("tuning.budget.dailyUsd")}
      htmlFor={id}
      help={t("tuning.budget.dailyUsdHelp")}
    >
      <NumberField
        id={id}
        decimal
        optional
        min={0}
        value={limits.dailyBudget.usd}
        placeholder={t("factory.budget.usdPlaceholder")}
        onChange={(usd) =>
          onChange({
            ...limits,
            dailyBudget: setBudget(limits.dailyBudget, { usd: usd || undefined }),
          })
        }
        className="h-8 text-[13px]"
      />
    </FactoryRow>
  );
}

/**
 * The rest of the spend limits (§10.1): a token budget beside the USD one, what counts against
 * the budget, and the optional per-item cap.
 */
export function SpendingGroup({
  limits,
  onChange,
}: {
  limits: FactoryLimits;
  onChange: (l: FactoryLimits) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const item = limits.itemBudget;
  return (
    <FactoryGroup title={t("tuning.budget.spending")}>
      <FactoryRow
        label={t("tuning.budget.dailyTokens")}
        htmlFor={`${id}-tok`}
        help={t("tuning.budget.dailyTokensHelp")}
      >
        <NumberField
          id={`${id}-tok`}
          optional
          min={0}
          value={limits.dailyBudget.tokens}
          placeholder={t("tuning.budget.noTokenLimit")}
          onChange={(tokens) =>
            onChange({
              ...limits,
              dailyBudget: setBudget(limits.dailyBudget, { tokens: tokens || undefined }),
            })
          }
          className="h-8 text-[13px]"
        />
      </FactoryRow>
      <SwitchRow
        label={t("tuning.budget.scope")}
        help={t("tuning.budget.scopeHelp")}
        checked={limits.budgetScope === "project"}
        onChange={(all) => onChange({ ...limits, budgetScope: all ? "project" : "factory" })}
      />
      <FactoryRow
        label={t("tuning.budget.itemUsd")}
        htmlFor={`${id}-item-usd`}
        help={t("tuning.budget.itemUsdHelp")}
        hint={t("tuning.budget.itemUsdHint")}
      >
        <NumberField
          id={`${id}-item-usd`}
          decimal
          optional
          min={0}
          value={item.usd}
          placeholder={t("factory.budget.noCap")}
          onChange={(usd) =>
            onChange({ ...limits, itemBudget: setBudget(item, { usd: usd || undefined }) })
          }
          className="h-8 text-[13px]"
        />
      </FactoryRow>
      <FactoryRow
        label={t("tuning.budget.itemTokens")}
        htmlFor={`${id}-item-tok`}
        help={t("tuning.budget.itemTokensHelp")}
      >
        <NumberField
          id={`${id}-item-tok`}
          optional
          min={0}
          value={item.tokens}
          placeholder={t("factory.budget.noCap")}
          onChange={(tokens) =>
            onChange({ ...limits, itemBudget: setBudget(item, { tokens: tokens || undefined }) })
          }
          className="h-8 text-[13px]"
        />
      </FactoryRow>
    </FactoryGroup>
  );
}
