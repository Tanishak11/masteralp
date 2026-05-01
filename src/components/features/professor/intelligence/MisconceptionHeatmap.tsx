"use client";

import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MisconceptionCluster } from "@/lib/types/cohort";

/**
 * Phase 13 — top-card misconception heatmap.
 *
 * Tag-cloud sized by share %. Each tile shows the cluster label, its
 * share, and a trend arrow.
 */
export function MisconceptionHeatmap({
  clusters,
}: {
  clusters: MisconceptionCluster[];
}) {
  if (clusters.length === 0) {
    return (
      <Card>
        <Title>Misconceptions trending</Title>
        <p className="text-xs text-muted-foreground">
          No misconception signal yet. Once Diagnostician memories accumulate
          and the post-grading classifier runs, clusters appear here.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <Title>Misconceptions trending</Title>
      <div className="flex flex-wrap gap-1.5">
        {clusters.map((c) => (
          <ClusterTile key={c.id} cluster={c} />
        ))}
      </div>
    </Card>
  );
}

function ClusterTile({ cluster }: { cluster: MisconceptionCluster }) {
  // Size by share %: 5–35% maps to 11–17 px font.
  const fontSize = 11 + Math.min(6, cluster.sharePct / 7);
  const Trend = cluster.trend7d === "rising"
    ? TrendingUp
    : cluster.trend7d === "falling"
      ? TrendingDown
      : Minus;
  const trendColor =
    cluster.trend7d === "rising"
      ? "text-rose-500"
      : cluster.trend7d === "falling"
        ? "text-emerald-500"
        : "text-muted-foreground";
  const fillIntensity = Math.min(0.4, cluster.sharePct / 100 + 0.1);
  return (
    <div
      className="flex items-center gap-1.5 rounded-md border border-border/60 px-2 py-1 leading-none"
      style={{
        fontSize: `${fontSize}px`,
        backgroundColor: `rgba(244, 63, 94, ${fillIntensity})`,
      }}
      title={`${cluster.label} · ${cluster.anonStudentIds.length} students · ${cluster.trend7d}`}
    >
      <span className="font-medium">{cluster.label}</span>
      <span className="text-muted-foreground tabular-nums">
        {cluster.sharePct.toFixed(0)}%
      </span>
      <Trend className={cn("h-3 w-3", trendColor)} />
    </div>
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
