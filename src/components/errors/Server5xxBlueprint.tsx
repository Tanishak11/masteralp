"use client";

import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { RefreshCcw, Mail } from "lucide-react";

/**
 * UX Wave 6 — 5xx blueprint.
 *
 * Full-page render for Next.js error.tsx boundaries. Mascot pose
 * `lost` plus a "blueprint" framing so the user feels Atlas is on it
 * rather than catastrophizing. Two CTAs: try again, or report.
 */
export function Server5xxBlueprint({
  errorId,
  onRetry,
  reportHref = "mailto:support@masteralp.io",
}: {
  errorId?: string;
  onRetry?: () => void;
  reportHref?: string;
}) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4">
      <div className="max-w-md w-full text-center">
        <div className="flex justify-center mb-5">
          <AtlasMascot pose="lost" size={120} animate />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-strong">
          The server stumbled.
        </h1>
        <p className="mt-2 text-sm text-ink leading-relaxed">
          Atlas is on it. Try again in a moment, or send us the error id below
          if it keeps happening.
        </p>
        {errorId && (
          <p className="mt-3 inline-block rounded-md bg-surface-canvas border border-border px-2 py-1 font-mono text-[11px] text-ink-muted">
            Error id: {errorId}
          </p>
        )}
        <div className="mt-6 flex items-center justify-center gap-3">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-pill bg-progress text-white px-4 py-2 text-sm font-semibold shadow-depth-1 hover:opacity-90"
            >
              <RefreshCcw className="h-4 w-4" /> Try again
            </button>
          )}
          <a
            href={reportHref}
            className="inline-flex items-center gap-1.5 rounded-pill bg-surface-elevated text-ink-strong border border-border px-4 py-2 text-sm font-semibold hover:bg-surface-canvas"
          >
            <Mail className="h-4 w-4" /> Report
          </a>
        </div>
      </div>
    </div>
  );
}
