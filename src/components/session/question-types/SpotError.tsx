"use client";

import { useHaptic } from "@/hooks/use-haptic";
import type { QuestionAnswer, QuestionRendererProps } from "@/lib/types/path";

/**
 * SpotError — type 9 of 13.
 *
 * Plan §4: "Show a flawed solution; find the mistake. Forces high-level
 * reasoning."
 *
 * Renders the steps as a numbered list; the student taps the step they
 * suspect is wrong. Selected step gets a soft spark-color outline (the
 * one place we use red — for misconception). One tap commits.
 */
type SEAnswer = Extract<QuestionAnswer, { type: "spot_error" }>;

export function SpotError({
  question,
  value,
  onChange,
  disabled,
}: QuestionRendererProps<SEAnswer>) {
  const haptic = useHaptic();
  const steps = question.steps ?? [];
  const selected = value?.suspectedIndex ?? null;

  function pick(i: number) {
    if (disabled) return;
    haptic("tap");
    onChange({ type: "spot_error", suspectedIndex: i });
  }

  return (
    <ol className="flex flex-col gap-2">
      {steps.map((step, i) => {
        const isSelected = selected === i;
        return (
          <li key={i} className="contents">
            <button
              type="button"
              onClick={() => pick(i)}
              disabled={disabled}
              aria-pressed={isSelected}
              aria-label={`Mark step ${i + 1} as the error`}
              className={`
                flex min-h-[56px] w-full items-start gap-3 rounded-xl border
                px-4 py-3 text-left text-base leading-snug
                transition-colors duration-150
                focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
                disabled:cursor-not-allowed disabled:opacity-50
                ${
                  isSelected
                    ? "border-[var(--accent-spark,#DC2626)] bg-[var(--accent-spark,#DC2626)]/8"
                    : "border-border bg-[var(--surface-elevated,white)] hover:border-foreground/30"
                }
              `}
            >
              <span
                aria-hidden="true"
                className={`
                  inline-flex h-6 w-6 shrink-0 items-center justify-center
                  rounded-full border text-xs font-medium tabular-nums
                  ${
                    isSelected
                      ? "border-[var(--accent-spark,#DC2626)] bg-[var(--accent-spark,#DC2626)] text-white"
                      : "border-border text-muted-foreground"
                  }
                `}
              >
                {i + 1}
              </span>
              <span className="flex-1 whitespace-pre-wrap font-mono text-[14px]">
                {step}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
