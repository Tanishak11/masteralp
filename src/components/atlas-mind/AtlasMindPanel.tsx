"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Activity, ChevronDown, ChevronUp, X } from "lucide-react";
import { AtlasMascot, type MascotPose } from "@/components/mascot/AtlasMascot";
import { MindActivityFeed } from "./MindActivityFeed";
import { usePreferences } from "@/hooks/use-preferences";
import { cn } from "@/lib/utils";
import type { MindActivity } from "@/lib/services/atlas-mind/activity-stream";

/** Pathnames where Atlas Mind must stay silent.
 *  P20/3c: the mock-exam taking surface needs the "no Atlas mid-test"
 *  guarantee. The review page is post-exam, so Atlas can come back
 *  there. Match exact `/student/exam/[id]/mock` (no trailing /review). */
const SILENT_PATH_RE = /^\/student\/exam\/[^/]+\/mock$/;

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

export function AtlasMindPanel() {
  const { preferences } = usePreferences();
  const [items, setItems] = useState<MindActivity[]>([]);
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [connected, setConnected] = useState(false);
  const sourceRef = useRef<EventSource | null>(null);

  const pathname = usePathname();
  const silentPath = pathname ? SILENT_PATH_RE.test(pathname) : false;
  const paused = preferences?.privacy.pauseAtlas ?? false;
  const hidden = dismissed || paused || silentPath;

  useEffect(() => {
    if (hidden) {
      sourceRef.current?.close();
      sourceRef.current = null;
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
            {head ? `${head.agentLabel} · ${head.summary}` : "Listening for council activity…"}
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
