"use client";

import { cn } from "@/lib/utils";
import type { PulseSummary } from "@/lib/types/lecture";

/**
 * Phase 14 — large quiet pulse meter for the prof's podium screen.
 *
 * Expressive but not animated — designed to be glanced, not watched.
 * Shows trailing-6m avg + n. Color reflects state: green ≥4, amber 3..4,
 * rose <3.
 */
export function PulseMeter({ summary }: { summary: PulseSummary | null }) {
  const t = summary?.trailing6m ?? { n: 0, avg: 0, lowPct: 0 };
  const avgPct = (t.avg / 5) * 100;
  const color =
    t.n === 0
      ? "text-muted-foreground"
      : t.avg >= 4
        ? "text-emerald-600 dark:text-emerald-400"
        : t.avg >= 3
          ? "text-amber-600 dark:text-amber-400"
          : "text-rose-600 dark:text-rose-400";
  const bar =
    t.n === 0
      ? "bg-muted"
      : t.avg >= 4
        ? "bg-emerald-500"
        : t.avg >= 3
          ? "bg-amber-500"
          : "bg-rose-500";

  return (
    <div className="rounded-2xl border border-border/40 bg-card p-6 space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Pulse meter
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {t.n} responses · last 6 min
        </p>
      </div>
      <div className="flex items-baseline gap-3">
        <p className={cn("text-5xl font-bold tabular-nums", color)}>
          {t.n === 0 ? "—" : t.avg.toFixed(1)}
        </p>
        <p className="text-base text-muted-foreground">/ 5</p>
      </div>
      <div className="h-2 bg-muted rounded-full overflow-hidden">
        <div
          className={cn("h-full transition-all", bar)}
          style={{ width: `${avgPct}%` }}
        />
      </div>
      {t.n > 0 && t.lowPct >= 0.3 && (
        <p className="text-xs text-rose-600 dark:text-rose-400">
          {Math.round(t.lowPct * 100)}% answered 1 or 2 — consider a reset.
        </p>
      )}
    </div>
  );
}
