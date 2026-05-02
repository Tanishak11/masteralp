"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Lightbulb, Loader2, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "@/hooks/use-session";
import { MarkdownLite } from "@/components/path/analysis-card/MarkdownLite";
import type { HintLevel, HintProgressionState } from "@/lib/types/path";

/**
 * HintProgression — Phase 10e.5.
 *
 * Three stacked buttons reveal Pedagogue-generated hints progressively:
 *
 *   Level 1 — frame the approach
 *   Level 2 — name the key step
 *   Level 3 — set up the equation
 *
 * Each tap fires `useSession().requestHint.mutate({ level })` — per the
 * P10e plan, hints are generated *one at a time* (more contextual to
 * the current student state than a batch generation). Server-side
 * caches each level on `SessionQuestion.analysisJson.hintProgression`,
 * so rapid re-renders don't burn extra Pedagogue calls.
 *
 * The button for level N+1 unlocks only after level N reveals — keeps
 * the student on the gentlest possible scaffold.
 */
export function HintProgression({
  sessionId,
  questionId,
  /** Optional fallback for legacy questions whose `Question.hint`
   *  field was populated by the question-creation pipeline. Rendered
   *  inline if the student hasn't requested any Pedagogue hints yet. */
  fallbackHint,
}: {
  sessionId: string;
  questionId: string;
  fallbackHint?: string | null;
}) {
  const session = useSession(sessionId);
  const [hints, setHints] = useState<HintProgressionState["hints"]>([]);
  const [pendingLevel, setPendingLevel] = useState<HintLevel | null>(null);
  const [error, setError] = useState<string | null>(null);

  const nextLevel: HintLevel | null =
    hints.length === 0 ? 1 : hints.length === 1 ? 2 : hints.length === 2 ? 3 : null;

  async function requestLevel(level: HintLevel) {
    if (pendingLevel) return;
    setPendingLevel(level);
    setError(null);
    try {
      const res = await session.requestHint.mutateAsync({
        sessionQuestionId: questionId,
        level,
      });
      setHints(res.hints);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPendingLevel(null);
    }
  }

  const HINT_LABELS: Record<HintLevel, string> = {
    1: "Frame the approach",
    2: "Name the key step",
    3: "Set up the equation",
  };

  // First-paint state: no hints requested yet. If the question has a
  // legacy `hint` field, surface a single small button that drops down
  // into the legacy text — this preserves backwards-compat for
  // question banks that pre-loaded hints at authoring time.
  if (hints.length === 0 && !pendingLevel && !nextLevel) {
    if (!fallbackHint) return null;
    return <LegacyHintFallback fallbackHint={fallbackHint} />;
  }

  return (
    <div className="space-y-2.5">
      {hints.map((hint) => (
        <motion.div
          key={hint.level}
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className={cn(
            "rounded-card border border-summit/30 bg-summit-soft px-4 py-3",
          )}
        >
          <div className="mb-1 flex items-center gap-2">
            <Lightbulb className="h-3.5 w-3.5 text-summit" />
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-summit">
              Hint {hint.level} · {HINT_LABELS[hint.level]}
            </span>
          </div>
          <MarkdownLite markdown={hint.textMarkdown} className="text-ink" />
        </motion.div>
      ))}

      <AnimatePresence>
        {nextLevel && (
          <motion.button
            key={`btn-${nextLevel}`}
            type="button"
            onClick={() => requestLevel(nextLevel)}
            disabled={pendingLevel !== null}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className={cn(
              "inline-flex items-center gap-2 rounded-pill px-3 py-1.5",
              "border border-border bg-card text-xs font-semibold text-ink",
              "transition-all duration-150 ease-snap",
              "hover:border-summit/40 hover:bg-summit-soft",
              "disabled:pointer-events-none disabled:opacity-50",
            )}
          >
            {pendingLevel === nextLevel ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Lightbulb className="h-3.5 w-3.5" />
            )}
            {pendingLevel === nextLevel
              ? "Atlas is thinking…"
              : `Hint ${nextLevel} — ${HINT_LABELS[nextLevel]}`}
          </motion.button>
        )}
      </AnimatePresence>

      {hints.length >= 3 && (
        <p className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
          <Lock className="h-3 w-3" />
          That's the last hint — you've got the setup. Take a swing.
        </p>
      )}

      {error && (
        <p className="text-[11px] text-spark">
          Couldn't fetch a hint — try again in a moment. ({error})
        </p>
      )}
    </div>
  );
}

function LegacyHintFallback({ fallbackHint }: { fallbackHint: string }) {
  const [shown, setShown] = useState(false);
  if (shown) {
    return (
      <motion.div
        initial={{ opacity: 0, height: 0 }}
        animate={{ opacity: 1, height: "auto" }}
        className="rounded-card border border-summit/30 bg-summit-soft px-4 py-3"
      >
        <div className="mb-1 flex items-center gap-2">
          <Lightbulb className="h-3.5 w-3.5 text-summit" />
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-summit">
            Hint
          </span>
        </div>
        <p className="text-sm text-ink">{fallbackHint}</p>
      </motion.div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => setShown(true)}
      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted transition-colors hover:text-ink"
    >
      <Lightbulb className="h-3.5 w-3.5" />
      Need a hint?
    </button>
  );
}
