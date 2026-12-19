import { DEFAULT_REVIEW_ROUNDS, type FactoryTuning, reviewsEnabled } from "@codeden/contracts";
import { useId } from "react";
import { NumberField } from "@/components/common/number-field";
import { useTranslation } from "@/lib/i18n";
import { FactoryRow, SwitchRow } from "./settings-rows";

/** The review knobs of the factory's tuning: whether pull requests are reviewed, and the rounds. */
export type ReviewDraft = Pick<FactoryTuning, "reviews" | "maxReviewRounds" | "maxFixAttempts">;

/**
 * The switch turned on or off. On with 0 review rounds (which also means off) brings the default
 * rounds back, so the switch and the rounds never disagree.
 */
export function withReviews(d: ReviewDraft, on: boolean): ReviewDraft {
  const rounds = on && d.maxReviewRounds === 0 ? DEFAULT_REVIEW_ROUNDS : d.maxReviewRounds;
  return { ...d, reviews: on, maxReviewRounds: rounds };
}

/** New review rounds: 0 turns reviews off, as the switch does. */
export function withReviewRounds(d: ReviewDraft, rounds: number): ReviewDraft {
  return { ...d, maxReviewRounds: rounds, reviews: rounds === 0 ? false : d.reviews };
}

/**
 * "Review pull requests" and its rounds, beside the fix rounds for failed checks (§10.1, Review
 * and revise), as rows of a settings group. The review rounds are disabled while reviews are off;
 * setting them to 0 turns reviews off.
 */
export function ReviewTuning({
  value,
  onChange,
}: {
  value: ReviewDraft;
  onChange: (next: ReviewDraft) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const on = reviewsEnabled(value);
  return (
    <>
      <SwitchRow
        label={t("tuning.review.label")}
        help={t("tuning.review.help")}
        hint={t("tuning.review.hint", { off: t("extra.reviewsOff.helpLower") })}
        checked={on}
        onChange={(next) => onChange(withReviews(value, next))}
      />
      <FactoryRow
        label={t("tuning.review.rounds")}
        htmlFor={`${id}-reviews`}
        help={on ? t("tuning.review.roundsHelp") : t("tuning.review.off")}
        hint={t("tuning.review.roundsHint")}
      >
        <NumberField
          id={`${id}-reviews`}
          min={0}
          value={value.maxReviewRounds}
          disabled={!on}
          onChange={(rounds) => onChange(withReviewRounds(value, rounds))}
          className="h-8 text-[13px]"
        />
      </FactoryRow>
      <FactoryRow
        label={t("tuning.review.fix")}
        htmlFor={`${id}-fixes`}
        help={t("tuning.review.fixHelp")}
        hint={t("tuning.review.fixHint")}
      >
        <NumberField
          id={`${id}-fixes`}
          min={0}
          value={value.maxFixAttempts}
          onChange={(maxFixAttempts) => onChange({ ...value, maxFixAttempts })}
          className="h-8 text-[13px]"
        />
      </FactoryRow>
    </>
  );
}
