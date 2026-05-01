"use client";

import { Camera, Upload } from "lucide-react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

/**
 * UX Wave 6 — Vision pipeline couldn't read the photo.
 *
 * Used by the W3 vision tutor when OCR + line-by-line analysis fails
 * (poor lighting, glare, handwriting illegible). Suggests one
 * concrete fix and offers re-take. Mascot pose `focused` because
 * Atlas is squinting, not lost.
 */
export function VisionFailCard({
  reason,
  onRetake,
}: {
  reason?: string;
  onRetake: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-pebble border border-thinking/30 bg-surface-elevated p-5 max-w-md flex items-start gap-4"
    >
      <AtlasMascot pose="focused" accessory="magnifier" size={72} animate />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink-strong">
          I couldn&apos;t read the photo clearly.
        </p>
        <p className="mt-1 text-sm text-ink leading-relaxed">
          {reason ?? "Try a brighter shot with the page flat — even small shadows trip me up."}
        </p>
        <button
          type="button"
          onClick={onRetake}
          className="mt-3 inline-flex items-center gap-1.5 rounded-pill bg-thinking text-white px-3 py-1.5 text-xs font-semibold shadow-depth-1 hover:opacity-90"
        >
          <Camera className="h-3.5 w-3.5" /> Re-take
          <span className="mx-1 opacity-50">·</span>
          <Upload className="h-3.5 w-3.5" /> Upload instead
        </button>
      </div>
    </div>
  );
}
