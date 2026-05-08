"use client";

import { useEffect, useRef } from "react";
import type { TranscriptChunkPublic } from "@/lib/types/lecture";

/**
 * Phase 14 — small auto-scrolling transcript ticker at the bottom of
 * the live screen. Designed to be glanced — large type, low contrast,
 * no animation that pulls focus from the room.
 */
export function TranscriptTicker({
  chunks,
}: {
  chunks: TranscriptChunkPublic[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.scrollTop = ref.current.scrollHeight;
  }, [chunks.length]);

  return (
    <div
      ref={ref}
      className="rounded-xl border border-border/40 bg-muted/20 p-3 max-h-32 overflow-y-auto text-xs leading-relaxed text-muted-foreground space-y-1"
    >
      {chunks.length === 0 ? (
        <p className="italic">Waiting for transcript chunks…</p>
      ) : (
        chunks.slice(-30).map((c) => (
          <div key={c.id}>
            {c.speaker && (
              <span className="font-medium text-foreground/70">
                {c.speaker}:{" "}
              </span>
            )}
            <span>{c.text}</span>
          </div>
        ))
      )}
    </div>
  );
}
