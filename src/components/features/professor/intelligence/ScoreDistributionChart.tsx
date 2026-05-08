"use client";

import { useState } from "react";
import { TrendingUp, TrendingDown, Minus, Calendar } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { EvidenceSheet } from "./EvidenceSheet";

/**
 * UX Wave 4 — predicted exam score distribution.
 *
 * Renders a bell-curve histogram (10 bins, 0–10 / 10–20 / … / 90–100)
 * with cohort mean ± stdev annotated. Click → evidence sheet showing
 * the per-bin counts, today vs 7 days ago.
 */

export type DistBin = {
  /** Inclusive lower bound, e.g. 0, 10, 20, ... 90. */
  min: number;
  /** Exclusive upper bound. */
  max: number;
  count: number;
};

export type ScoreDistributionPayload = {
  assessmentTitle: string;
  dueDate: string; // ISO
  bins: DistBin[]; // 10 bins
  cohortMean: number; // 0..1
  cohortStdev: number; // 0..1
  sevenDayDeltaMean: number | null;
};

export function ScoreDistributionChart({ data }: { data: ScoreDistributionPayload }) {
  const [open, setOpen] = useState(false);
  const W = 320;
  const H = 110;
  const totalN = data.bins.reduce((s, b) => s + b.count, 0);
  const max = Math.max(1, ...data.bins.map((b) => b.count));
  const meanPct = data.cohortMean * 100;

  const trend =
    data.sevenDayDeltaMean === null || Math.abs(data.sevenDayDeltaMean) < 0.005
      ? "flat"
      : data.sevenDayDeltaMean > 0
        ? "up"
        : "down";

  return (
    <>
      <article
        className="rounded-card border border-border bg-card p-5 shadow-depth-1 hover:shadow-depth-2 transition-shadow ease-snap cursor-pointer"
        onClick={() => setOpen(true)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setOpen(true)}
      >
        <header className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
              Predicted score
            </p>
            <p className="mt-0.5 text-sm font-bold text-ink-strong truncate">
              {data.assessmentTitle}
            </p>
            <p className="text-[11px] text-ink-muted flex items-center gap-1 mt-0.5">
              <Calendar className="h-3 w-3" /> due{" "}
              {new Date(data.dueDate).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
            </p>
          </div>
          <Badge
            variant="outline"
            className={cn(
              "rounded-pill text-[10px] font-bold uppercase tracking-widest",
              trend === "up" && "border-progress/40 text-progress-deep bg-progress-soft",
              trend === "down" && "border-destructive/40 text-destructive bg-destructive/10",
              trend === "flat" && "border-border text-ink-muted bg-card",
            )}
          >
            {trend === "up" && <TrendingUp className="h-3 w-3 mr-1" />}
            {trend === "down" && <TrendingDown className="h-3 w-3 mr-1" />}
            {trend === "flat" && <Minus className="h-3 w-3 mr-1" />}
            {data.sevenDayDeltaMean === null
              ? "Day 1"
              : `${data.sevenDayDeltaMean >= 0 ? "+" : ""}${(data.sevenDayDeltaMean * 100).toFixed(1)}%`}
          </Badge>
        </header>

        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-28" aria-hidden>
          <defs>
            <linearGradient id="dist-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-progress)" stopOpacity="0.85" />
              <stop offset="100%" stopColor="var(--accent-progress)" stopOpacity="0.35" />
            </linearGradient>
          </defs>
          {/* Bins */}
          {data.bins.map((b, i) => {
            const x = 12 + i * ((W - 24) / data.bins.length);
            const w = (W - 24) / data.bins.length - 4;
            const h = (b.count / max) * (H - 30);
            const y = H - 18 - h;
            return (
              <rect
                key={i}
                x={x}
                y={y}
                width={w}
                height={h}
                rx="3"
                fill="url(#dist-grad)"
              />
            );
          })}
          {/* Cohort mean line */}
          <line
            x1={12 + (meanPct / 100) * (W - 24)}
            x2={12 + (meanPct / 100) * (W - 24)}
            y1="6"
            y2={H - 18}
            stroke="var(--accent-momentum-deep)"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
        </svg>
        <div className="mt-1 flex items-center justify-between text-[11px] text-ink-muted font-mono">
          <span>0</span>
          <span>μ {meanPct.toFixed(0)}% · σ {(data.cohortStdev * 100).toFixed(1)}%</span>
          <span>100</span>
        </div>
        <p className="mt-2 text-[11px] text-ink-subtle">
          {totalN} students · click to see today vs last week
        </p>
      </article>
      <EvidenceSheet
        open={open}
        onOpenChange={setOpen}
        title={`${data.assessmentTitle} — predicted distribution`}
        subtitle={`${totalN} students · cohort mean ${meanPct.toFixed(1)}% · σ ${(data.cohortStdev * 100).toFixed(1)}%`}
        items={data.bins.map((b) => ({
          id: `${b.min}-${b.max}`,
          label: `${b.min}–${b.max}%`,
          detail: `${b.count} student${b.count === 1 ? "" : "s"}`,
          rightChip:
            totalN === 0 ? null : `${((b.count / totalN) * 100).toFixed(0)}%`,
        }))}
      />
    </>
  );
}
