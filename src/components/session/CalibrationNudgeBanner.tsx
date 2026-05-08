"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Brain, X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * CalibrationNudgeBanner — Phase 11 P11/5.
 *
 * Calm one-line banner that surfaces above PerQuestionLoop when the
 * student's confidence-vs-accuracy gap exceeds the calibration
 * thresholds (see `/api/mastery-path/session/v3/[id]/calibration-nudge`).
 *
 * Polls the calibration endpoint every N answered questions and
 * shows the Coach-written line. Dismissible; auto-suppresses for
 * the rest of the current window once dismissed.
 *
 * Visual: thin pill above the question prompt, blue (overconfident)
 * or green (underconfident — credit yourself). Never red. Never
 * persistent — fades after 12s if not dismissed.
 */

const POLL_AT_QUESTIONS_ANSWERED = [5, 10, 15, 20, 25];
const AUTO_DISMISS_MS = 12_000;

type NudgeKind = "overconfident" | "underconfident";

type NudgeResponse = {
  kind: NudgeKind | null;
  copy: string;
  delta: number;
  sampleSize: number;
};

export function CalibrationNudgeBanner({
  sessionId,
  questionsAnsweredTotal,
}: {
  sessionId: string;
  /** Total answered count across the session — drives the poll cadence. */
  questionsAnsweredTotal: number;
}) {
  const [nudge, setNudge] = useState<NudgeResponse | null>(null);
  const [dismissed, setDismissed] = useState<Set<number>>(new Set());

  // Poll the calibration endpoint at the configured question-answered
  // milestones. Skip if this milestone was already dismissed.
  useEffect(() => {
    const milestone = POLL_AT_QUESTIONS_ANSWERED.find(
      (m) => questionsAnsweredTotal === m,
    );
    if (!milestone) return;
    if (dismissed.has(milestone)) return;

    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(
          `/api/mastery-path/session/v3/${sessionId}/calibration-nudge`,
        );
        if (!r.ok) return;
        const j = (await r.json()) as NudgeResponse;
        if (!cancelled && j.kind && j.copy.trim().length > 0) {
          setNudge(j);
        }
      } catch {
        // Decorative — swallow.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [questionsAnsweredTotal, sessionId, dismissed]);

  // Auto-dismiss after AUTO_DISMISS_MS so it doesn't linger.
  useEffect(() => {
    if (!nudge) return;
    const t = setTimeout(() => setNudge(null), AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [nudge]);

  function handleDismiss() {
    if (nudge) {
      setDismissed((prev) => new Set(prev).add(questionsAnsweredTotal));
    }
    setNudge(null);
  }

  return (
    <AnimatePresence>
      {nudge?.kind && (
        <motion.div
          key={`nudge-${questionsAnsweredTotal}`}
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22 }}
          className={cn(
            "mx-auto flex max-w-2xl items-center gap-2.5 rounded-pill",
            "border px-4 py-2 text-[12px]",
            nudge.kind === "overconfident"
              ? "border-thinking/20 bg-thinking-soft text-thinking"
              : "border-progress/30 bg-progress-soft text-progress-deep",
          )}
          role="status"
          aria-live="polite"
        >
          <Brain className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
          <span className="flex-1 leading-snug">{nudge.copy}</span>
          <button
            type="button"
            onClick={handleDismiss}
            className="opacity-60 transition-opacity hover:opacity-100"
            aria-label="Dismiss calibration nudge"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
