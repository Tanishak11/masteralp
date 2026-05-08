"use client";

import { useState } from "react";

import { useHaptic } from "@/hooks/use-haptic";

/**
 * WarmupPrompt — pre-session beat 1 (plan §4).
 *
 * "Before any graded question, a single recall prompt:
 *
 *      What was the chain rule again?
 *      Type one sentence — anything you remember.
 *
 *      [                                                  ]
 *      ▸ Continue                              Skip warmup ›
 *
 * The student's typed sentence is scored by Reflection (mechanism /
 * transfer / terminology). It establishes a retrieval baseline for
 * Diagnostician *and* gets the brain into the topic before formal
 * questions. No pressure — anything counts."
 *
 * Behavior:
 * - Submit (Enter or button) → calls `onContinue(text)` with the typed
 *   sentence. The server-side Reflection scoring (P11) lives in
 *   `/api/mastery-path/session/warmup`.
 * - Skip → calls `onContinue("")` so the journey advances without a
 *   warmup retrieval signal.
 *
 * No real validation — anything counts. The whole point is to lower
 * the bar so the student types *something*.
 */
export function WarmupPrompt({
  promptText,
  onContinue,
}: {
  promptText: string;
  onContinue: (recallText: string) => void;
}) {
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const haptic = useHaptic();

  function handleContinue() {
    if (submitting) return;
    setSubmitting(true);
    haptic("tap");
    onContinue(text.trim());
  }

  function handleSkip() {
    if (submitting) return;
    setSubmitting(true);
    onContinue("");
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleContinue();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Warm up
        </p>
        <h1 className="text-balance text-[var(--type-hero,28px)] font-medium leading-tight tracking-tight">
          {promptText}
        </h1>
        <p className="text-sm text-muted-foreground">
          Type one sentence — anything you remember.
        </p>
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        rows={4}
        placeholder="Type what comes to mind…"
        aria-label="Recall prompt"
        className="
          w-full resize-none rounded-2xl border border-border
          bg-[var(--surface-elevated,white)] p-4 text-base leading-relaxed
          placeholder:text-muted-foreground/50
          focus:border-foreground/30 focus:outline-none
        "
      />

      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={handleContinue}
          disabled={submitting}
          className="
            inline-flex items-center gap-2 rounded-full
            bg-[var(--accent-momentum,#FF9600)] px-5 py-2.5
            text-sm font-semibold text-stone-900
            disabled:opacity-50
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2
          "
        >
          ▸ Continue
        </button>
        <button
          type="button"
          onClick={handleSkip}
          disabled={submitting}
          className="
            text-sm text-muted-foreground/80 underline underline-offset-4
            decoration-dotted hover:text-foreground
            focus-visible:outline-none focus-visible:text-foreground
          "
        >
          Skip warmup ›
        </button>
      </div>
    </div>
  );
}
