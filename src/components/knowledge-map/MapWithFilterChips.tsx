"use client";

import { useMemo, useState } from "react";

import type { KnowledgeMapData } from "@/lib/types/path";
import { cn } from "@/lib/utils";

import { KnowledgeMap } from "./KnowledgeMap";
import type { LayoutMode } from "./layoutEngine";

/**
 * MapWithFilterChips — Phase 24 (Pillar 7) P-kmap/1.
 *
 * Thin client wrapper that puts a filter-chip rail above the
 * KnowledgeMap. Plan §4.5 + §4.7 — "filter chips (All / Foundation /
 * This week / Midterm 2 / Weak / Mastered)". This first slice ships
 * the four mastery-based filters; the syllabus-week + exam-coverage
 * chips need cross-referencing the syllabus structure and land in a
 * follow-on slice.
 *
 * Filter math:
 *   all        — full data (no filter)
 *   weak       — masteryState === "in_progress"
 *   mastered   — masteryState === "mastered"
 *   unstarted  — masteryState === "unstarted"
 *
 * Edges where either endpoint isn't visible are dropped — otherwise
 * React Flow draws dangling arrows.
 */

type FilterKind =
  | "all"
  | "this_week"
  | "weak"
  | "mastered"
  | "unstarted"
  | "foundation"
  | "worked_on";

const FILTERS: Array<{ value: FilterKind; label: string; tone: string }> = [
  { value: "all", label: "All", tone: "border-border" },
  { value: "this_week", label: "This week", tone: "border-momentum/50" },
  { value: "foundation", label: "Foundation", tone: "border-sky-500/40" },
  { value: "worked_on", label: "Worked on", tone: "border-violet-500/40" },
  { value: "weak", label: "Weak", tone: "border-amber-500/40" },
  { value: "unstarted", label: "Unstarted", tone: "border-ink-subtle/40" },
  { value: "mastered", label: "Mastered", tone: "border-emerald-500/40" },
];

/** Time-spent floor for the "worked on" filter — 1 minute mirrors
 *  the per-node badge threshold in ConceptNode (P-kmap/2). */
const WORKED_ON_MIN_MS = 60_000;

export function MapWithFilterChips({
  data,
  courseId,
}: {
  data: KnowledgeMapData;
  courseId: string;
}) {
  const [filter, setFilter] = useState<FilterKind>("all");
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("prereq");

  const filteredData: KnowledgeMapData = useMemo(() => {
    if (filter === "all") return data;
    const visibleIds = new Set(
      data.nodes
        .filter((n) => {
          if (filter === "this_week")
            return (
              data.currentWeekNumber !== null &&
              n.weekIndex === data.currentWeekNumber
            );
          if (filter === "foundation") return n.prereqDepth === 0;
          if (filter === "worked_on")
            return (n.timeSpentMs ?? 0) >= WORKED_ON_MIN_MS;
          if (filter === "weak") return n.masteryState === "in_progress";
          if (filter === "mastered") return n.masteryState === "mastered";
          if (filter === "unstarted") return n.masteryState === "unstarted";
          return true;
        })
        .map((n) => n.id),
    );
    const nodes = data.nodes.filter((n) => visibleIds.has(n.id));
    const edges = data.edges.filter(
      (e) => visibleIds.has(e.sourceId) && visibleIds.has(e.targetId),
    );
    return {
      ...data,
      nodes,
      edges,
    };
  }, [data, filter]);

  // Per-bucket counts shown inside each chip — gives the student a
  // sense of distribution before they tap.
  const counts = useMemo(() => {
    const out: Record<FilterKind, number> = {
      all: data.nodes.length,
      this_week: 0,
      foundation: 0,
      worked_on: 0,
      weak: 0,
      mastered: 0,
      unstarted: 0,
    };
    for (const n of data.nodes) {
      if (
        data.currentWeekNumber !== null &&
        n.weekIndex === data.currentWeekNumber
      ) {
        out.this_week += 1;
      }
      if (n.prereqDepth === 0) out.foundation += 1;
      if ((n.timeSpentMs ?? 0) >= WORKED_ON_MIN_MS) out.worked_on += 1;
      if (n.masteryState === "in_progress") out.weak += 1;
      else if (n.masteryState === "mastered") out.mastered += 1;
      else if (n.masteryState === "unstarted") out.unstarted += 1;
    }
    return out;
  }, [data.nodes, data.currentWeekNumber]);

  return (
    <div className="space-y-3">
      <div
        className="flex flex-wrap items-center gap-2"
        role="tablist"
        aria-label="Filter map by mastery"
        data-testid="map-filter-chips"
      >
        <div
          className="mr-1 inline-flex rounded-pill border border-border bg-card p-0.5"
          role="group"
          aria-label="Map layout"
          data-testid="map-layout-toggle"
        >
          {(
            [
              { value: "prereq", label: "Prereqs" },
              { value: "time", label: "Time spent" },
            ] as const
          ).map((m) => {
            const isActive = layoutMode === m.value;
            return (
              <button
                key={m.value}
                type="button"
                aria-pressed={isActive}
                onClick={() => setLayoutMode(m.value)}
                className={cn(
                  "rounded-pill px-3 py-1 text-xs font-semibold transition-colors",
                  isActive
                    ? "bg-momentum/10 text-ink"
                    : "text-ink-muted hover:text-ink",
                )}
                data-testid={`map-layout-${m.value}`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
        {FILTERS.map((f) => {
          const isActive = f.value === filter;
          const count = counts[f.value];
          const isEmpty = count === 0 && f.value !== "all";
          return (
            <button
              key={f.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setFilter(f.value)}
              disabled={isEmpty}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-pill border px-3 py-1 text-xs font-semibold",
                "transition-colors",
                isActive
                  ? "border-momentum bg-momentum/10 text-ink"
                  : `${f.tone} bg-card text-ink-muted hover:bg-canvas`,
                "disabled:cursor-not-allowed disabled:opacity-40",
              )}
              data-testid={`map-filter-${f.value}`}
            >
              {f.label}
              <span className="text-[10px] tabular-nums text-ink-subtle">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {filteredData.nodes.length === 0 ? (
        <div
          className="flex h-[calc(100vh-260px)] items-center justify-center rounded-2xl border border-border bg-card"
          data-testid="map-filter-empty"
        >
          <p className="text-sm text-ink-muted">
            No concepts in this filter yet.
          </p>
        </div>
      ) : (
        <KnowledgeMap
          data={filteredData}
          courseId={courseId}
          layoutMode={layoutMode}
        />
      )}
    </div>
  );
}
