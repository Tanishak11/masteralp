"use client";

import { MicOff, RotateCcw } from "lucide-react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

/**
 * UX Wave 6 — Voice connection drop.
 *
 * Used by tutor + future Phase 10 voice surfaces when the realtime
 * audio channel disconnects. Calm copy, mascot in `lost` pose, retry
 * call-to-action.
 */
export function VoiceDropCard({
  onRetry,
}: {
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-pebble border border-momentum/30 bg-surface-elevated p-5 max-w-md flex items-start gap-4"
    >
      <AtlasMascot pose="lost" size={64} animate />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink-strong flex items-center gap-2">
          <MicOff className="h-4 w-4 text-momentum-deep" />
          Lost your voice for a moment.
        </p>
        <p className="mt-1 text-sm text-ink leading-relaxed">
          The connection blinked. I haven&apos;t lost any of what you said —
          just the live audio link.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex items-center gap-1.5 rounded-pill bg-progress text-white px-3 py-1.5 text-xs font-semibold shadow-depth-1 hover:opacity-90"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reconnect
        </button>
      </div>
    </div>
  );
}
