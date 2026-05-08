"use client";

import type { QuestionAnswer, QuestionRendererProps } from "@/lib/types/path";

/**
 * OpenResponse — type 4 of 13.
 *
 * Multi-line text answer for conceptual depth questions ("explain the
 * intuition behind the chain rule"). Auto-grows up to ~10 lines.
 *
 * Server-side, the Open-Response Grader returns rubric tile rows that
 * surface inside the Analysis Card (P10). Nothing about that grading
 * is the renderer's concern — it just owns the text.
 *
 * Optional `onSpeak` callback hooks up the "Speak it ›" affordance
 * (voice teach-back fallback). For P9 the button is rendered as
 * disabled when `onSpeak` is omitted; P11 wires it through to the
 * VoiceTeachBack flow.
 */
type ORAnswer = Extract<QuestionAnswer, { type: "open_response" }>;

export function OpenResponse({
  question,
  value,
  onChange,
  disabled,
  onSpeak,
}: QuestionRendererProps<ORAnswer> & { onSpeak?: () => void }) {
  const text = value?.text ?? "";
  return (
    <div className="flex flex-col gap-2">
      <label className="sr-only" htmlFor={`open-${question.id}`}>
        {question.prompt}
      </label>
      <textarea
        id={`open-${question.id}`}
        value={text}
        onChange={(e) =>
          onChange({ type: "open_response", text: e.target.value })
        }
        disabled={disabled}
        rows={5}
        placeholder="Take a swing — anything counts."
        className="
          w-full resize-y rounded-xl border border-border
          bg-[var(--surface-elevated,white)] px-5 py-4
          text-base leading-relaxed text-foreground
          placeholder:text-muted-foreground/50
          focus:border-[var(--accent-momentum,#FF9600)] focus:outline-none
          disabled:opacity-50
        "
      />
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="tabular-nums">
          {text.trim().length === 0 ? "" : `${text.trim().split(/\s+/).length} words`}
        </span>
        <button
          type="button"
          onClick={onSpeak}
          disabled={disabled || !onSpeak}
          className="
            text-muted-foreground/80 underline underline-offset-4 decoration-dotted
            hover:text-foreground disabled:opacity-50
            focus-visible:outline-none focus-visible:text-foreground
          "
        >
          Speak it ›
        </button>
      </div>
    </div>
  );
}
