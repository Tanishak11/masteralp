"use client";

import { useMemo } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { StreamingText } from "@/components/streaming/StreamingText";

/**
 * UX Wave 2 — single-line ribbon under the question card that streams
 * the Director's "why" when the session phase changes.
 *
 * The session-engine writes a phase reason into `Session.phaseReason`
 * (or returns it on the SSE phase-change event in W3). For W2 we
 * accept the reason as a prop and stream it on phase-id changes.
 *
 * Renders nothing when the reason is empty.
 */

type Props = {
  /** Phase identifier — when this changes, the ribbon re-streams. */
  phaseId: string;
  /** One-line reason from the Director. */
  reason: string | null | undefined;
  /** Optional dismiss handler — when supplied, the user can close the ribbon. */
  onDismiss?: () => void;
};

export function ReasoningRibbon({ phaseId, reason, onDismiss }: Props) {
  const text = useMemo(() => (reason ?? "").trim(), [reason]);
  if (text.length === 0) return null;

  return (
    <div
      key={phaseId}
      className={cn(
        "flex items-center gap-2.5 rounded-pill border border-thinking/20",
        "bg-thinking-soft px-4 py-2 text-[12px] text-thinking",
        "shadow-depth-1 animate-in-up",
      )}
    >
      <Sparkles className="h-3.5 w-3.5 shrink-0 text-thinking" />
      <span className="flex-1 min-w-0 leading-snug">
        <StreamingText text={text} cps={36} className="text-thinking" />
      </span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-thinking/70 hover:text-thinking text-[11px] font-bold uppercase tracking-widest"
          aria-label="Hide reasoning ribbon"
        >
          ×
        </button>
      )}
    </div>
  );
}
