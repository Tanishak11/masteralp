"use client";

import { useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import type { PredictedScoreDistribution as Distribution } from "@/lib/types/cohort";

/**
 * Phase 13 — predicted exam score distribution card.
 *
 * Bar chart of cohort score predictions for the selected upcoming
 * assessment. When multiple assessments are coming up, a small
 * selector lets the professor flip between them.
 */
export function PredictedScoreDistribution({
  distributions,
}: {
  distributions: Distribution[];
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);

  if (distributions.length === 0) {
    return (
      <Card>
        <Title>Predicted exam score distribution</Title>
        <p className="text-xs text-muted-foreground">
          No upcoming assessments scheduled within 21 days.
        </p>
      </Card>
    );
  }

  const dist = distributions[selectedIdx];
  const data = dist.bins.map((b) => ({
    range: `${b.lower}-${b.upper}`,
    count: b.count,
    midpoint: (b.lower + b.upper) / 2,
  }));

  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <Title>Predicted score distribution</Title>
        {distributions.length > 1 && (
          <select
            value={selectedIdx}
            onChange={(e) => setSelectedIdx(parseInt(e.target.value, 10))}
            className="text-xs border border-border/60 rounded px-1.5 py-0.5 bg-card max-w-[160px] truncate"
          >
            {distributions.map((d, i) => (
              <option key={d.assessmentId} value={i}>
                {d.assessmentTitle}
              </option>
            ))}
          </select>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        {dist.assessmentTitle} · due {formatDate(dist.dueDate)}
      </p>

      <div className="h-32 -mx-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            <XAxis
              dataKey="range"
              tick={{ fontSize: 9, fill: "currentColor" }}
              tickLine={false}
              axisLine={false}
              interval={1}
            />
            <YAxis hide />
            <Tooltip
              cursor={false}
              contentStyle={{
                fontSize: 11,
                background: "hsl(var(--card))",
                border: "1px solid hsl(var(--border))",
                borderRadius: 6,
                padding: "4px 8px",
              }}
            />
            <Bar dataKey="count" radius={[3, 3, 0, 0]}>
              {data.map((d, i) => (
                <Cell key={i} fill={`hsl(${Math.round(d.midpoint * 1.2)} 70% 55%)`} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="flex items-baseline gap-3 text-xs">
        <span className="text-muted-foreground">Cohort mean</span>
        <span className="font-bold tabular-nums">
          {(dist.cohortMean * 100).toFixed(1)}%
        </span>
        <span className="text-muted-foreground">σ</span>
        <span className="font-mono tabular-nums">
          {(dist.cohortStdev * 100).toFixed(1)}%
        </span>
        {dist.sevenDayDeltaMean !== null && (
          <span
            className={
              dist.sevenDayDeltaMean >= 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            }
          >
            {dist.sevenDayDeltaMean >= 0 ? "▲" : "▼"}{" "}
            {(Math.abs(dist.sevenDayDeltaMean) * 100).toFixed(1)}% vs 7d
          </span>
        )}
      </div>
    </Card>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border/40 bg-card p-4 space-y-2.5">
      {children}
    </div>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">
      {children}
    </p>
  );
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
