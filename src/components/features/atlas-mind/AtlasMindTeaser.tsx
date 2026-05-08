"use client";

import { useEffect, useState } from "react";
import { Activity, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * UX Wave 3 — Atlas Mind teaser strip.
 *
 * A small calm strip that surfaces the most-recent council activity
 * (Strategist updated week plan, Verifier double-checked, Examiner
 * composed next question, etc.). The full live SSE-driven panel lands
 * in W7; for W3 we render the most recent 3 activity hints fetched
 * from /api/student/atlas-mind/recent on mount, then refresh every
 * 30 seconds.
 *
 * Hidden when no recent activity is available.
 */

type Activity = {
  agentId: string;
  agentLabel: string;
  summary: string;
  ts: string;
};

type Props = {
  className?: string;
};

export function AtlasMindTeaser({ className }: Props) {
  const [items, setItems] = useState<Activity[]>([]);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function tick() {
      try {
        const r = await fetch("/api/student/atlas-mind/recent");
        if (r.ok) {
          const j = (await r.json()) as { activities: Activity[] };
          if (!cancelled) {
            setItems(j.activities ?? []);
            setLoaded(true);
          }
        } else {
          setLoaded(true);
        }
      } catch {
        setLoaded(true);
      }
    }
    tick();
    const handle = setInterval(tick, 30_000);
    return () => {
      cancelled = true;
      clearInterval(handle);
    };
  }, []);

  if (!loaded || items.length === 0) return null;

  const head = items[0];
  return (
    <div
      className={cn(
        "fixed bottom-3 right-3 z-30 rounded-card border border-border bg-card shadow-depth-floating",
        "max-w-xs hide-in-focus",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 p-2.5 text-left hover:bg-muted/30 transition-colors"
        aria-expanded={open}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-pill bg-thinking-soft text-thinking shrink-0">
          <Activity className="h-3.5 w-3.5" strokeWidth={2.4} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
            Atlas mind
          </p>
          <p className="text-[12px] font-medium text-ink-strong truncate">
            {head.agentLabel} · {head.summary}
          </p>
        </div>
      </button>
      {open && (
        <ul className="border-t border-border p-2 space-y-1.5 bg-surface-warm max-h-64 overflow-y-auto">
          {items.map((it, i) => (
            <li key={i} className="text-[12px] leading-snug text-ink">
              <span className="text-thinking font-bold uppercase text-[10px] tracking-widest">
                {it.agentLabel}
              </span>{" "}
              {it.summary}
            </li>
          ))}
          <li className="pt-2 border-t border-border text-[10px] text-ink-subtle leading-snug flex items-start gap-1.5">
            <Sparkles className="h-2.5 w-2.5 mt-0.5 shrink-0" />
            Live council activity. Full panel in W7.
          </li>
        </ul>
      )}
    </div>
  );
}
