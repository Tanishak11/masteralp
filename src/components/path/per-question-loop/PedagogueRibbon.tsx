"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { StreamingText } from "@/components/streaming/StreamingText";

/**
 * PedagogueRibbon — Phase 10e.5.
 *
 * Live banner above the question prompt that shows the Pedagogue's
 * strategy `reasoningLine` *during* the question (not after). Mirrors
 * the visual language of `ReasoningRibbon` but is sourced from the
 * lightweight `/api/mastery-path/session/[sessionId]/pedagogue-ribbon`
 * GET endpoint — no SSE, just a single fetch on mount cached server-side.
 *
 * Empty / loading / error are calm: nothing renders until we have a
 * real reasoningLine. The ribbon is decorative — the question still
 * works without it.
 */
export function PedagogueRibbon({
  sessionId,
  questionId,
}: {
  sessionId: string;
  questionId: string;
}) {
  const [reasoningLine, setReasoningLine] = useState<string>("");

  // Resets the line on every (sessionId, questionId) change while the
  // server-fetched explanation streams in. The setState-in-effect is
  // a synchronisation with external state.
  useEffect(() => {
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReasoningLine("");

    (async () => {
      try {
        const r = await fetch(
          `/api/mastery-path/session/${sessionId}/pedagogue-ribbon?questionId=${encodeURIComponent(
            questionId,
          )}`,
        );
        if (!r.ok) return;
        const j = (await r.json()) as { reasoningLine?: string };
        if (!cancelled && j.reasoningLine && j.reasoningLine.trim().length > 0) {
          setReasoningLine(j.reasoningLine);
        }
      } catch {
        // swallow — ribbon is decorative
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sessionId, questionId]);

  return (
    <AnimatePresence>
      {reasoningLine && (
        <motion.div
          key={questionId}
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.24 }}
          className={cn(
            "flex items-center gap-2.5 rounded-pill border border-thinking/20",
            "bg-thinking-soft px-4 py-2 text-[12px] text-thinking",
            "shadow-[var(--depth-1)]",
          )}
          role="status"
          aria-live="polite"
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-thinking" />
          <span className="flex-1 min-w-0 leading-snug">
            <StreamingText
              text={reasoningLine}
              cps={48}
              className="text-thinking"
            />
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
