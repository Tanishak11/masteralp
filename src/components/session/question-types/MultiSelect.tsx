"use client";

import { useHaptic } from "@/hooks/use-haptic";
import type { QuestionAnswer, QuestionRendererProps } from "@/lib/types/path";

/**
 * MultiSelect — type 2 of 13. "Pick all that are true."
 *
 * Same visual language as MultipleChoice (large tiles, ≥56px) but the
 * selection state is multi. We render a checkbox glyph instead of A/B/C
 * letters so the multi-select intent is unambiguous.
 */
type MSAnswer = Extract<QuestionAnswer, { type: "multi_select" }>;

export function MultiSelect({
  question,
  value,
  onChange,
  disabled,
}: QuestionRendererProps<MSAnswer>) {
  const haptic = useHaptic();
  const options = question.options ?? [];
  const selected = new Set(value?.selectedIndices ?? []);

  function toggle(i: number) {
    if (disabled) return;
    haptic("tap");
    const next = new Set(selected);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    onChange({
      type: "multi_select",
      selectedIndices: Array.from(next).sort((a, b) => a - b),
    });
  }

  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="sr-only">{question.prompt}</legend>
      <p className="mb-1 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
        Pick all that are true
      </p>
      {options.map((opt, i) => {
        const isOn = selected.has(i);
        return (
          <button
            key={i}
            type="button"
            onClick={() => toggle(i)}
            disabled={disabled}
            aria-pressed={isOn}
            className={`
              flex min-h-[56px] w-full items-center gap-3 rounded-xl border
              px-4 py-3 text-left text-base leading-snug
              transition-colors duration-150
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
              disabled:cursor-not-allowed disabled:opacity-50
              ${
                isOn
                  ? "border-[var(--accent-momentum,#FF9600)] bg-[var(--accent-momentum,#FF9600)]/10"
                  : "border-border bg-[var(--surface-elevated,white)] hover:border-foreground/30"
              }
            `}
          >
            <span
              aria-hidden="true"
              className={`
                inline-flex h-5 w-5 shrink-0 items-center justify-center
                rounded border-2
                ${
                  isOn
                    ? "border-[var(--accent-momentum,#FF9600)] bg-[var(--accent-momentum,#FF9600)] text-stone-900"
                    : "border-border bg-transparent"
                }
              `}
            >
              {isOn ? "✓" : ""}
            </span>
            <span className="flex-1">{opt}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
