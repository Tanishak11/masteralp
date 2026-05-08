"use client";

import { RotateCcw, AlertCircle } from "lucide-react";

/**
 * UX Wave 6 — LLM call failure pill.
 *
 * Inline, non-modal, sits where the streamed answer would have. Keeps
 * Atlas's voice non-judgmental ("I had trouble thinking…") and offers
 * a single retry. Used by tutor/explain/streaming surfaces.
 */
export function LlmFailPill({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="inline-flex items-center gap-2 rounded-pill border border-destructive/30 bg-surface-elevated px-3 py-1.5 text-sm text-ink"
    >
      <AlertCircle className="h-4 w-4 text-destructive" />
      <span>I had trouble thinking about that.</span>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1 text-xs font-semibold text-momentum-deep hover:underline"
      >
        <RotateCcw className="h-3 w-3" /> Try again
      </button>
    </div>
  );
}
