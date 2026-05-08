"use client";

import { useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { StreamingText } from "@/components/streaming/StreamingText";
import { DEMO_FAKE_ATLAS_ACTIVITY } from "@/lib/demo/fixtures";

/**
 * UX Wave 8 — /demo Atlas Mind overlay.
 *
 * Mimics the W7 AtlasMindPanel but reads from a fixture loop instead
 * of the SSE endpoint. Cycles through the 3 demo activity rows on a
 * 4s cadence so the visitor sees the council "thinking" while they
 * play through. No real DB / SSE — purely cosmetic.
 */
export function DemoAtlasMindOverlay() {
  const [revealedCount, setRevealedCount] = useState(1);
  useEffect(() => {
    const t = setInterval(() => {
      setRevealedCount((n) =>
        n < DEMO_FAKE_ATLAS_ACTIVITY.length ? n + 1 : n,
      );
    }, 4000);
    return () => clearInterval(t);
  }, []);

  const items = DEMO_FAKE_ATLAS_ACTIVITY.slice(0, revealedCount);

  return (
    <aside
      className="fixed bottom-3 right-3 z-30 w-[320px] rounded-card border border-border bg-card shadow-depth-floating hide-in-focus"
      aria-label="Atlas Mind — demo"
    >
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-surface-warm/40 rounded-t-card">
        <AtlasMascot pose="thinking" size={28} />
        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1">
          <Activity className="h-3 w-3" /> Atlas Mind · demo
        </p>
        <span className="ml-auto h-1.5 w-1.5 rounded-full bg-progress animate-pulse" aria-label="live" />
      </div>
      <ul className="p-2.5 space-y-2 max-h-72 overflow-y-auto">
        {items.map((it) => (
          <li
            key={it.id}
            className="rounded-tile border border-border bg-surface-canvas px-3 py-2 animate-in-fade"
          >
            <p className="text-[10px] font-bold uppercase tracking-widest text-thinking">
              {it.agentLabel}
            </p>
            <p className="mt-1 text-xs text-ink leading-snug">
              <StreamingText key={it.id} text={it.summary} cps={32} caret={false} />
            </p>
          </li>
        ))}
      </ul>
    </aside>
  );
}
