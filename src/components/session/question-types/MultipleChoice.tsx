"use client";

import { useHaptic } from "@/hooks/use-haptic";
import type { QuestionAnswer, QuestionRendererProps } from "@/lib/types/path";

/**
 * MultipleChoice — type 1 of 13.
 *
 * Plan §4 visual rules:
 * - Vertical stack of large tiles. NEVER a 2-col grid (which the legacy
 *   UI used).
 * - Tap target ≥ 56px.
 * - Selected state: momentum-accent border + soft fill.
 * - Hover: subtle border darken.
 *
 * One-tap commit pattern: tapping a choice immediately calls onChange;
 * the parent renders the submit affordance. No "select then click submit"
 * two-step.
 */
type MCAnswer = Extract<QuestionAnswer, { type: "multiple_choice" }>;

export function MultipleChoice({
  question,
  value,
  onChange,
  disabled,
}: QuestionRendererProps<MCAnswer>) {
  const haptic = useHaptic();
  const options = question.options ?? [];
  const selected = value?.selectedIndex ?? null;

  function pick(i: number) {
    if (disabled) return;
    haptic("tap");
    onChange({ type: "multiple_choice", selectedIndex: i });
  }

  return (
    <fieldset
      className="flex flex-col gap-2.5"
      aria-label="Multiple choice options"
    >
      <legend className="sr-only">{question.prompt}</legend>
      {options.map((opt, i) => {
        const isSelected = selected === i;
        return (
          <button
            key={i}
            type="button"
            onClick={() => pick(i)}
            disabled={disabled}
            aria-pressed={isSelected}
            className={`
              flex min-h-[56px] w-full items-center gap-3 rounded-xl border
              px-4 py-3 text-left text-base leading-snug
              transition-colors duration-150
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
              disabled:cursor-not-allowed disabled:opacity-50
              ${
                isSelected
                  ? "border-[var(--accent-momentum,#FF9600)] bg-[var(--accent-momentum,#FF9600)]/10 text-foreground"
                  : "border-border bg-[var(--surface-elevated,white)] text-foreground hover:border-foreground/30"
              }
            `}
          >
            <span
              aria-hidden="true"
              className={`
                inline-flex h-6 w-6 shrink-0 items-center justify-center
                rounded-full border text-xs font-medium
                ${
                  isSelected
                    ? "border-[var(--accent-momentum,#FF9600)] bg-[var(--accent-momentum,#FF9600)] text-stone-900"
                    : "border-border text-muted-foreground"
                }
              `}
            >
              {String.fromCharCode(65 + i)}
            </span>
            <span className="flex-1">{opt}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
