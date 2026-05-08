"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, ChevronDown, ChevronUp, X } from "lucide-react";
import { AtlasMascot, type MascotPose } from "@/components/mascot/AtlasMascot";
import { MindActivityFeed } from "./MindActivityFeed";
import { useIsAtlasMindSilent } from "./AtlasMindSilenceContext";
import { usePreferences } from "@/hooks/use-preferences";
import { cn } from "@/lib/utils";
import type { MindActivity } from "@/lib/services/atlas-mind/activity-stream";

/**
 * UX Wave 7 — Atlas Mind panel (replaces the W3 teaser).
 *
 * Bottom-right floating card. Two states:
 *   - Collapsed: head row showing the most recent activity + chevron
 *   - Expanded: full live feed (max 50 rows) + dismiss control
 *
 * SSE-driven. The mascot icon in the header switches pose based on
 * which agent is most active right now (thinking / focused / celebrating).
 *
 * Honors `prefs.privacy.pauseAtlas` — when paused, the panel hides
 * itself entirely and unsubscribes from the stream.
 */

// 2026-05 audit P1-11: when no activity arrives for this many ms the
// panel auto-collapses to a thin pill — "Listening for council
// activity…" was sitting permanently at the bottom-right of every
// authenticated page even when nothing was happening, which read like
// an empty loading spinner.
const IDLE_AFTER_MS = 30_000;

export function AtlasMindPanel() {
  const { preferences } = usePreferences();
  const [items, setItems] = useState<MindActivity[]>([]);
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [connected, setConnected] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const sourceRef = useRef<EventSource | null>(null);

  // Tick once a second so the idle threshold below is reactive
  // without requiring a re-render on every parent change.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(id);
  }, []);

  const silentPath = useIsAtlasMindSilent();
  const paused = preferences?.privacy.pauseAtlas ?? false;
  const hidden = dismissed || paused || silentPath;
  const lastTsRaw = items[items.length - 1]?.ts;
  const lastTs = lastTsRaw ? new Date(lastTsRaw).getTime() : 0;
  const idle = lastTs === 0 || now - lastTs > IDLE_AFTER_MS;

  // Subscribes to the SSE stream — every setConnected / setItems call
  // here is a synchronisation with the external EventSource. Cleanup
  // closes the source.
  useEffect(() => {
    if (hidden) {
      sourceRef.current?.close();
      sourceRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setConnected(false);
      return;
    }
    let source: EventSource | null = null;
    try {
      source = new EventSource("/api/student/atlas-mind/stream");
      sourceRef.current = source;
      source.addEventListener("hello", () => setConnected(true));
      source.addEventListener("activity", (event: MessageEvent<string>) => {
        try {
          const item = JSON.parse(event.data) as MindActivity;
          setItems((prev) => {
            if (prev.some((p) => p.id === item.id)) return prev;
            return [...prev, item].slice(-50);
          });
        } catch {
          /* swallow */
        }
      });
      source.addEventListener("timeout", () => {
        source?.close();
        setConnected(false);
      });
      source.onerror = () => {
        setConnected(false);
      };
    } catch {
      setConnected(false);
    }
    return () => {
      source?.close();
      sourceRef.current = null;
    };
  }, [hidden]);

  if (hidden) return null;

  const head = items[items.length - 1];
  const mascotPose = recentMascotPose(items);

  return (
    <div
      className={cn(
        "fixed bottom-20 right-20 md:bottom-6 md:right-20 z-30 rounded-card border border-border bg-card shadow-depth-floating hide-in-focus",
        open ? "w-[340px]" : "max-w-xs",
      )}
      role="status"
      aria-live="polite"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 p-2.5 text-left hover:bg-muted/30 transition-colors rounded-card"
        aria-expanded={open}
      >
        <AtlasMascot pose={mascotPose} size={32} />
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
            <Activity className="h-3 w-3" /> Atlas Mind
            {connected && (
              <span className="h-1.5 w-1.5 rounded-full bg-progress animate-pulse" aria-label="connected" />
            )}
          </p>
          <p className="text-[12px] font-medium text-ink-strong truncate">
            {head && !idle
              ? `${head.agentLabel} · ${head.summary}`
              : head
                ? `Quiet — last: ${head.agentLabel} · ${head.summary}`
                : "Quiet — Atlas runs when you start a session."}
          </p>
        </div>
        {open ? (
          <ChevronDown className="h-4 w-4 text-ink-subtle" />
        ) : (
          <ChevronUp className="h-4 w-4 text-ink-subtle" />
        )}
      </button>
      {open && (
        <div className="border-t border-border p-2.5 bg-surface-warm/40 max-h-80 overflow-y-auto rounded-b-card">
          <MindActivityFeed items={items} />
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="mt-2 inline-flex items-center gap-1 text-[10px] text-ink-muted hover:text-ink-strong"
          >
            <X className="h-3 w-3" /> Dismiss for this session
          </button>
        </div>
      )}
    </div>
  );
}

function recentMascotPose(items: MindActivity[]): MascotPose {
  if (items.length === 0) return "thinking";
  // Heuristic: most-recent agent dictates pose.
  const last = items[items.length - 1]!;
  if (last.kind === "nudge") return "encouraging";
  if (last.agentId === "verifier") return "focused";
  if (last.agentId === "examiner") return "thinking";
  if (last.agentId === "open-response-grader") return "focused";
  return "thinking";
}
