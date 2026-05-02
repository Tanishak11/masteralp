"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Loader2, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { transitions } from "@/lib/motion/transitions";
import { useSession } from "@/hooks/use-session";
import { MarkdownLite } from "@/components/path/analysis-card/MarkdownLite";
import type { AnalysisSection } from "@/lib/types/path";
import type { RescueState } from "@/lib/types/session";

/**
 * RescueCard — Phase 11 (Path 100×).
 *
 * Calm interrupt that fires when the student has missed 2+ in a row.
 * Per prior plan §5.10 RESCUE phase:
 *
 *   ✋ Take a breath.
 *
 *   Two in a row missed — that's the system telling you to pause,
 *   not a report card. Here's a different angle on the same idea.
 *
 *   ── worked example ──
 *   1. Identify the rule that applies.
 *   2. ...
 *
 *   ▸ I'm ready to keep going
 *
 * No question input, no scoring — just a worked example + a soft
 * "I'm ready" CTA. The student dismisses → the orchestrator advances
 * to the next staged question.
 *
 * The worked example is fetched lazily via the existing
 * `requestWorkedExample` mutation against the *trigger* question
 * (the most recent one the student got wrong). Pedagogue with
 * `intent: 'generate_worked_example'` produces a step-by-step
 * solution as Markdown — rendered through `MarkdownLite` for KaTeX
 * + bold + code support.
 */
export function RescueCard({
  sessionId,
  rescueState,
  onContinue,
}: {
  sessionId: string;
  rescueState: RescueState;
  onContinue: () => void | Promise<void>;
}) {
  const session = useSession(sessionId);
  const [workedExample, setWorkedExample] =
    useState<AnalysisSection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // Lazy fetch the worked example on mount. The triggerQuestionId is
  // the SessionQuestion the student just missed.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const res = await session.requestWorkedExample.mutateAsync({
          sessionQuestionId: rescueState.triggerQuestionId,
        });
        if (!cancelled) setWorkedExample(res.workedExample);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rescueState.triggerQuestionId]);

  async function handleContinue() {
    if (pending) return;
    setPending(true);
    try {
      await onContinue();
    } finally {
      setPending(false);
    }
  }

  return (
    <motion.div
      {...transitions.pageBreathIn}
      className="mx-auto w-full max-w-2xl"
      data-testid="rescue-card"
      role="region"
      aria-label="Atlas rescue"
    >
      {/* Header — soft amber, never red. We don't want shame here. */}
      <header className="flex items-start gap-3 mb-5">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-summit-soft text-summit">
          <ShieldAlert className="h-5 w-5" strokeWidth={2.4} />
        </span>
        <div className="flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-summit">
            Atlas pause
          </p>
          <h2 className="mt-1 text-[var(--type-h2)] font-semibold leading-tight tracking-tight text-ink">
            Take a breath.
          </h2>
          <p className="mt-2 text-[var(--type-body)] leading-relaxed text-ink-muted">
            {rescueState.consecutiveWrong} in a row missed on{" "}
            <span className="font-semibold text-ink">
              {rescueState.triggerTopicName}
            </span>
            . That&rsquo;s the system telling you to pause, not a report card.
            Here&rsquo;s a different angle on the same idea.
          </p>
        </div>
      </header>

      {/* Worked example body */}
      <div className="rounded-card border border-border bg-card p-6 mb-5">
        <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-thinking">
          Worked example
        </p>
        {loading && !workedExample && (
          <div
            className="space-y-2"
            role="status"
            aria-label="Atlas is preparing a worked example"
          >
            <div className="h-3 w-2/3 animate-pulse rounded-pill bg-muted" />
            <div className="h-3 w-5/6 animate-pulse rounded-pill bg-muted" />
            <div className="h-3 w-1/2 animate-pulse rounded-pill bg-muted" />
            <div className="h-3 w-4/6 animate-pulse rounded-pill bg-muted" />
          </div>
        )}
        {error && !workedExample && (
          <p className="text-sm text-ink-muted">
            Atlas couldn&rsquo;t pull a worked example just now — that&rsquo;s
            okay. Take 30 seconds, then keep going.
          </p>
        )}
        {workedExample && (
          <MarkdownLite markdown={workedExample.textMarkdown} />
        )}
      </div>

      {/* CTA — single calm action */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={handleContinue}
          disabled={pending}
          className={cn(
            "inline-flex items-center gap-2 rounded-pill",
            "bg-momentum px-5 py-2.5 text-sm font-bold text-white",
            "transition-all duration-150 ease-snap hover:bg-momentum-deep",
            "shadow-[var(--depth-1)]",
            "disabled:pointer-events-none disabled:opacity-50",
          )}
          data-testid="rescue-continue"
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <>
              I&rsquo;m ready to keep going
              <ArrowRight className="h-4 w-4" strokeWidth={2.4} />
            </>
          )}
        </button>
      </div>
    </motion.div>
  );
}
