"use client";

import { Calendar, Sparkles } from "lucide-react";
import type { StrategistOutput } from "@/lib/agents/definitions/council";

/**
 * Phase 5 — Week Strip.
 *
 * 7 chips (Mon → Sun) above the mountain showing the Strategist's
 * recommended chunks for the current week. Today is highlighted; days
 * with planned chunks render the chunk count + total minutes; empty
 * days render a soft "—" so the row stays visually rhythmic.
 *
 * The Strategist may emit up to 8 weeks (`payload.weekPlan`). The strip
 * renders ONLY the week that contains today; the full plan is
 * available via the Strategy panel (future Phase 5b).
 */

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

type Chunk = StrategistOutput["weekPlan"][number]["chunks"][number];

interface Props {
  plan: StrategistOutput;
  /** ISO date of the week-start (Monday) the plan is anchored to. */
  weekStart: string;
  /** Empty/loading state — render skeleton placeholders. */
  loading?: boolean;
  /** Source: cached / fresh / empty. Drives a tiny status pill. */
  source?: "cached" | "fresh" | "empty";
}

export function WeekStrip({ plan, weekStart, loading, source }: Props) {
  const week = plan.weekPlan.find(
    (w) => w.weekStart.slice(0, 10) === weekStart.slice(0, 10),
  );
  const chunks = week?.chunks ?? [];

  const today = new Date();
  const todayDow = (() => {
    const d = today.getUTCDay();
    return d === 0 ? 6 : d - 1; // Mon=0..Sun=6
  })();

  // Heuristic distribution: spread the week's chunks across non-weekend
  // days when the Strategist didn't tag day-level. Future iterations
  // will let the Strategist emit per-day chunks; for now we group by
  // priority order into Mon-Fri.
  const perDay: Chunk[][] = Array.from({ length: 7 }, () => []);
  if (chunks.length > 0) {
    chunks
      .slice()
      .sort((a, b) => b.priority - a.priority)
      .forEach((c, i) => {
        // Distribute primarily over Mon..Fri (0..4)
        perDay[i % 5].push(c);
      });
  }

  const emptyState = source === "empty" || (!loading && chunks.length === 0);

  return (
    <section
      aria-label="Week plan"
      data-testid="week-strip"
      className="rounded-2xl border bg-card p-4 shadow-sm"
    >
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Calendar className="size-4 text-muted-foreground" aria-hidden />
          Your week
        </h2>
        {source && source !== "empty" && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {source === "fresh" ? "fresh" : "cached"}
          </span>
        )}
      </header>

      <div className="grid grid-cols-7 gap-2">
        {DAYS.map((label, i) => {
          const dayChunks = perDay[i] ?? [];
          const totalMin = dayChunks.reduce((acc, c) => acc + c.estMinutes, 0);
          const isToday = i === todayDow;

          if (loading) {
            return (
              <div
                key={label}
                className="h-16 animate-pulse rounded-lg bg-muted/40"
              />
            );
          }

          return (
            <div
              key={label}
              className={`flex flex-col items-center justify-center rounded-lg border px-2 py-2 text-center text-xs ${
                isToday
                  ? "border-primary/40 bg-primary/5 font-semibold text-primary"
                  : "border-border bg-background text-muted-foreground"
              }`}
            >
              <div className="text-[10px] uppercase tracking-wide">{label}</div>
              {dayChunks.length === 0 ? (
                <div className="mt-1 text-base text-muted-foreground/60">—</div>
              ) : (
                <>
                  <div className="mt-1 text-sm font-semibold">
                    {dayChunks.length} {dayChunks.length === 1 ? "chunk" : "chunks"}
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {totalMin}m
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {emptyState && (
        <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
          <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Atlas will draft your week plan once your syllabus and a few
          sessions are in. For now, focus on Today.
        </p>
      )}
    </section>
  );
}
