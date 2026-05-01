"use client";

import { useState } from "react";
import { Sparkles, ArrowRight, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

/**
 * UX Wave 4 — predictive cohort heatmap x-ray.
 *
 * Hover overlay for the misconception heatmap that surfaces, for each
 * cluster, which intervention would shift which student's projected
 * score by how much. Click → drill sheet with the cluster's full
 * impact projection.
 *
 * Pure UI shell — accepts payload via props so the parent drives the
 * data fetch. The actual prediction model (Phase 12 phase-decision +
 * Phase 13 cohort snapshots) feeds projected deltas through.
 */

export type ImpactRow = {
  studentAnonId: string;
  /** Predicted score delta in percentage points if the intervention runs. */
  deltaPct: number;
  /** Confidence band on the delta (e.g. ±2.4). */
  delta95Pct: number;
};

export type ClusterImpact = {
  clusterId: string;
  clusterLabel: string;
  /** Which intervention id (from CohortSnapshotPayload.suggestedInterventions) would help most. */
  bestInterventionId: string;
  bestInterventionHeadline: string;
  studentsAffected: number;
  averageDeltaPct: number;
  perStudent: ImpactRow[];
};

type Props = {
  impacts: ClusterImpact[];
};

export function CohortHeatmapXRay({ impacts }: Props) {
  const [active, setActive] = useState<ClusterImpact | null>(null);

  if (impacts.length === 0) {
    return (
      <article className="rounded-card border border-dashed border-border bg-card p-5 text-xs text-ink-muted">
        Predictive x-ray needs at least one suggested intervention to model.
        Click <span className="font-semibold">Refresh now</span> to regenerate
        the snapshot once interventions surface.
      </article>
    );
  }

  return (
    <>
      <article className="rounded-card border border-border bg-card p-5 shadow-depth-1 space-y-3">
        <header className="flex items-center justify-between gap-3">
          <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
            <Sparkles className="h-3 w-3 text-thinking" />
            Predictive cohort x-ray
          </p>
          <Badge
            variant="outline"
            className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-border bg-card text-ink-muted"
          >
            {impacts.length} cluster{impacts.length === 1 ? "" : "s"}
          </Badge>
        </header>
        <p className="text-xs text-ink-muted leading-relaxed">
          For each misconception cluster, Atlas projects which suggested
          intervention shifts the most students' scores. Hover a row to
          see the per-student deltas.
        </p>
        <ul className="space-y-2">
          {impacts.map((c) => (
            <li
              key={c.clusterId}
              className="group flex items-start gap-3 rounded-tile border border-border bg-card p-3 hover:border-thinking/30 hover:shadow-depth-1 transition-all ease-snap cursor-pointer"
              onClick={() => setActive(c)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setActive(c)}
            >
              <span
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-pill",
                  c.averageDeltaPct >= 6
                    ? "bg-progress-soft text-progress-deep"
                    : c.averageDeltaPct >= 3
                      ? "bg-momentum-soft text-momentum-deep"
                      : "bg-thinking-soft text-thinking",
                )}
              >
                <Sparkles className="h-4 w-4" strokeWidth={2.4} />
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-ink-strong">{c.clusterLabel}</p>
                <p className="mt-0.5 text-xs text-ink-muted leading-snug">
                  → <span className="font-semibold text-thinking">{c.bestInterventionHeadline}</span>
                </p>
                <p className="mt-1 text-[11px] text-ink-subtle font-mono">
                  {c.studentsAffected} student{c.studentsAffected === 1 ? "" : "s"} ·
                  +{c.averageDeltaPct.toFixed(1)}% mean projected lift
                </p>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "rounded-pill text-[10px] font-bold uppercase tracking-widest shrink-0",
                  c.averageDeltaPct >= 6
                    ? "border-progress/30 bg-progress-soft text-progress-deep"
                    : "border-momentum/30 bg-momentum-soft text-momentum-deep",
                )}
              >
                +{c.averageDeltaPct.toFixed(1)}%
              </Badge>
              <ArrowRight className="h-3.5 w-3.5 self-center text-ink-subtle group-hover:translate-x-0.5 transition-transform" />
            </li>
          ))}
        </ul>
      </article>

      <Sheet open={active !== null} onOpenChange={(v) => !v && setActive(null)}>
        <SheetContent side="right" className="w-full sm:max-w-md p-0 overflow-y-auto">
          {active && (
            <>
              <SheetHeader className="border-b border-border p-6 pb-5 space-y-3 bg-surface-warm">
                <div className="flex items-start gap-3">
                  <AtlasMascot pose="thinking" size={48} animate />
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                      Predicted impact
                    </p>
                    <SheetTitle className="text-base leading-snug font-bold tracking-tight">
                      {active.clusterLabel}
                    </SheetTitle>
                    <p className="text-xs text-ink-muted mt-1">
                      → {active.bestInterventionHeadline}
                    </p>
                  </div>
                </div>
              </SheetHeader>
              <div className="p-6 space-y-4">
                <div className="rounded-card bg-progress-soft border border-progress/30 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-progress-deep">
                    Mean projected lift
                  </p>
                  <p className="mt-1 text-2xl font-bold text-progress-deep tabular-nums">
                    +{active.averageDeltaPct.toFixed(1)}%
                  </p>
                  <p className="text-[11px] text-progress-deep/80 mt-1">
                    {active.studentsAffected} student
                    {active.studentsAffected === 1 ? "" : "s"} affected
                  </p>
                </div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                  Per-student projected delta
                </p>
                {active.perStudent.length === 0 ? (
                  <p className="text-sm text-ink-muted">
                    Per-student projections aren't available for this cluster yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {active.perStudent.slice(0, 12).map((row) => (
                      <li
                        key={row.studentAnonId}
                        className="flex items-center gap-3 rounded-tile border border-border bg-card p-3"
                      >
                        <span className="font-mono text-[12px] text-ink-muted w-16 shrink-0">
                          {row.studentAnonId.slice(-6)}
                        </span>
                        <div className="flex-1 h-1.5 rounded-pill bg-muted overflow-hidden">
                          <div
                            className="h-full bg-progress"
                            style={{
                              width: `${Math.min(100, Math.max(0, row.deltaPct * 5))}%`,
                            }}
                          />
                        </div>
                        <span className="text-[12px] font-mono tabular-nums text-progress-deep w-16 text-right shrink-0">
                          +{row.deltaPct.toFixed(1)}%
                          <span className="text-ink-subtle">
                            {" "}±{row.delta95Pct.toFixed(1)}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-[11px] text-ink-subtle leading-relaxed pt-2 border-t border-border flex items-start gap-2">
                  <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                  Projections are model-estimated, not guaranteed. Atlas
                  factors in BKT trajectory, prereq depth, and the
                  intervention's worked-example coverage when forecasting.
                </p>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
