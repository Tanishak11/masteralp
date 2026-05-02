"use client";

import type { QuestionAnswer, QuestionRendererProps } from "@/lib/types/path";

/**
 * ShortAnswer — type 3 of 13.
 *
 * One-line input. No priming. Used for retrieval recall ("what's the
 * derivative of sin(x)?"). Generous height + 18px text so the answer
 * doesn't feel cramped.
 */
type SAAnswer = Extract<QuestionAnswer, { type: "short_answer" }>;

export function ShortAnswer({
  question,
  value,
  onChange,
  disabled,
}: QuestionRendererProps<SAAnswer>) {
  const text = value?.text ?? "";
  return (
    <label className="flex flex-col gap-2">
      <span className="sr-only">{question.prompt}</span>
      <input
        type="text"
        value={text}
        onChange={(e) =>
          onChange({ type: "short_answer", text: e.target.value })
        }
        disabled={disabled}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder="Type your answer…"
        className="
          w-full rounded-xl border border-border
          bg-[var(--surface-elevated,white)] px-5 py-4
          text-[18px] leading-relaxed text-foreground
          placeholder:text-muted-foreground/50
          focus:border-[var(--accent-momentum,#FF9600)] focus:outline-none
          disabled:opacity-50
        "
      />
    </label>
  );
}
