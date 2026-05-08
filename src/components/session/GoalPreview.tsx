"use client";

import { useEffect } from "react";

import { useHaptic } from "@/hooks/use-haptic";

/**
 * GoalPreview — pre-session beat 3 (plan §4).
 *
 *      Today we're going to clear chain rule.
 *      ~22 minutes · 9 questions · one teach-back
 *
 *      ▸ Begin
 *
 * "Student knows exactly what they're signing up for. No ambiguity."
 *
 * Single tap (or Space/Enter) → onBegin. Haptic on press.
 */
export function GoalPreview({
  conceptName,
  estimatedMinutes,
  questionCount,
  hasTeachBack = true,
  onBegin,
}: {
  conceptName: string;
  estimatedMinutes: number;
  questionCount: number;
  hasTeachBack?: boolean;
  onBegin: () => void;
}) {
  const haptic = useHaptic();

  function begin() {
    haptic("level-up");
    onBegin();
  }

  // Single-keystroke: Space or Enter begins.
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if (e.key !== " " && e.key !== "Enter") return;
      const t = e.target as HTMLElement | null;
      if (!t || t !== document.body) return;
      e.preventDefault();
      begin();
    }
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col gap-8 text-center">
      <div className="space-y-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Goal
        </p>
        <h1 className="text-balance text-[var(--type-hero,28px)] font-medium leading-tight tracking-tight">
          Today we&rsquo;re going to clear {conceptName}.
        </h1>
        <p className="text-sm tabular-nums text-muted-foreground">
          ~{estimatedMinutes} minutes · {questionCount} questions
          {hasTeachBack ? " · one teach-back" : ""}
        </p>
      </div>

      <div className="flex justify-center">
        <button
          type="button"
          onClick={begin}
          aria-keyshortcuts="Space Enter"
          className="
            inline-flex items-center gap-2 rounded-full
            bg-[var(--accent-momentum,#FF9600)] px-6 py-3
            text-base font-semibold text-stone-900
            shadow-[0_2px_0_rgba(120,80,30,0.18)]
            transition-transform duration-150 ease-[var(--motion-snap)]
            hover:translate-y-[-1px] active:translate-y-[1px]
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
          "
        >
          <span aria-hidden="true">▸</span>
          <span>Begin</span>
        </button>
      </div>
    </div>
  );
}
