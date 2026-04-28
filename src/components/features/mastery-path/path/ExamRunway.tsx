"use client";

import { Target, AlertTriangle } from "lucide-react";
import type { StrategistOutput } from "@/lib/agents/definitions/council";

/**
 * Phase 5 — Exam Runway.
 *
 * Compact panel summarising the Strategist's milestones (next graded
 * events with a target pKnown) and risk flags. Rendered on the Path
 * tab next to the WeekStrip. Designed to be glanceable: each row is one
 * milestone + days remaining + required pKnown bar.
 *
 * Risk flags surface when the Strategist projects a milestone won't be
 * met at current pace — the flag text comes verbatim from the agent.
 */

interface Props {
  plan: StrategistOutput;
  loading?: boolean;
}

export function ExamRunway({ plan, loading }: Props) {
  const milestones = plan.milestones.slice(0, 4);
  const riskFlags = plan.riskFlags.slice(0, 3);

  if (loading) {
    return (
      <section className="rounded-2xl border bg-card p-4 shadow-sm">
        <div className="mb-3 h-4 w-32 animate-pulse rounded bg-muted/40" />
        <div className="space-y-2">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="h-12 animate-pulse rounded-lg bg-muted/40"
            />
          ))}
        </div>
      </section>
    );
  }

  if (milestones.length === 0 && riskFlags.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Exam runway"
      data-testid="exam-runway"
      className="rounded-2xl border bg-card p-4 shadow-sm"
    >
      <header className="mb-3 flex items-center gap-2">
        <Target className="size-4 text-muted-foreground" aria-hidden />
        <h2 className="text-sm font-semibold">Exam runway</h2>
      </header>

      {milestones.length > 0 && (
        <ul className="space-y-2">
          {milestones.map((m, i) => {
            const days = daysFromNow(m.atDate);
            const pct = Math.round(m.requiredPKnown * 100);
            const urgent = days !== null && days <= 7;
            return (
              <li
                key={`${m.label}-${i}`}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${
                  urgent
                    ? "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40"
                    : "border-border bg-background"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{m.label}</div>
                  <div className="text-xs text-muted-foreground">
                    {days === null
                      ? m.atDate
                      : days <= 0
                        ? "today"
                        : days === 1
                          ? "tomorrow"
                          : `${days} days`}
                    {" · target "}
                    {pct}% mastery
                  </div>
                </div>
                <div className="flex h-2 w-16 shrink-0 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${pct}%` }}
                    aria-hidden
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {riskFlags.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {riskFlags.map((r, i) => (
            <li
              key={`${r.kind}-${i}`}
              className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50/60 px-2.5 py-1.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
            >
              <AlertTriangle
                className="mt-0.5 size-3.5 shrink-0"
                aria-hidden
              />
              <span className="leading-snug">{r.message}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function daysFromNow(iso: string): number | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  const diffMs = d.getTime() - now.getTime();
  return Math.ceil(diffMs / (24 * 60 * 60 * 1000));
}
