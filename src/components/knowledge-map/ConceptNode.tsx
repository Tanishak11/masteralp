"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";

import type { MapNode } from "@/lib/types/path";

/**
 * ConceptNode — custom React Flow node for the Knowledge Map.
 *
 * Plan §4.5 visual rules:
 * - Mostly monochrome.
 * - Mastered: full-opacity outline, solid fill.
 * - In-progress: half-opacity.
 * - Unstarted: low-opacity outline only.
 * - Exam-coverage: 4px ring in the tonal accent. Calm pulse on hover.
 *
 * The node carries `data: MapNode` (the typed payload) so downstream
 * onNodeClick handlers can route directly to the ConceptSheet without
 * an extra lookup.
 *
 * Memoized — React Flow re-renders the whole graph on selection
 * changes; we don't want to repaint every node every time.
 */
function ConceptNodeBase({ data, selected }: NodeProps) {
  const node = data as unknown as MapNode;
  const onExam = node.examCoverage.length > 0;

  // 2026-05 audit P1-10: previous unstarted=0.18 made the map
  // unreadable for any course where students hadn't touched most
  // concepts (i.e. every course before week 4). Tightened so unstarted
  // nodes are clearly readable but visibly different from active ones.
  // Mastered=1, in_progress=0.85, unstarted=0.65.
  const masteryOpacity =
    node.masteryState === "mastered"
      ? 1
      : node.masteryState === "in_progress"
        ? 0.85
        : 0.65;

  return (
    <div
      className="relative"
      style={{ width: 168, height: 56 }}
      data-mastery={node.masteryState}
      data-on-exam={onExam ? "true" : "false"}
    >
      {/* Exam-coverage glow ring — 4px ring in summit gold. */}
      {onExam ? (
        <div
          aria-hidden="true"
          className="
            pointer-events-none absolute inset-[-4px] rounded-[14px]
            ring-[3px] ring-[var(--accent-summit,#FFD27A)]/70
          "
        />
      ) : null}
      {/* The card itself. */}
      <div
        className={`
          flex h-full w-full items-center justify-center
          rounded-[10px] border bg-[var(--surface-elevated,white)]
          px-3 text-center text-[12px] font-medium leading-tight
          transition-all duration-150
          ${selected ? "border-foreground shadow-[var(--shadow-depth-2)]" : "border-border"}
        `}
        style={{ opacity: masteryOpacity }}
      >
        <span className="line-clamp-2">{node.label}</span>
      </div>
      {/* Mastery percentage badge — bottom-right, tiny. Only for nodes
          that have any mastery signal. */}
      {node.masteryState !== "unstarted" ? (
        <span
          className="
            absolute bottom-[-6px] right-[-2px] rounded-full
            bg-[var(--surface-canvas,white)] px-1.5 py-[1px]
            text-[10px] font-medium tabular-nums text-muted-foreground
            shadow-[var(--shadow-depth-1)]
          "
        >
          {Math.round(node.masteryScore)}%
        </span>
      ) : null}
      {/* Time-spent badge — bottom-LEFT, only when time ≥ 1 minute.
          Pillar 7 P-kmap/2 — the "shape of where attention went" data
          surfaces here ahead of the full time-axis layout swap. */}
      {node.timeSpentMs >= 60_000 ? (
        <span
          className="
            absolute bottom-[-6px] left-[-2px] rounded-full
            bg-[var(--surface-canvas,white)] px-1.5 py-[1px]
            text-[10px] font-medium tabular-nums text-muted-foreground
            shadow-[var(--shadow-depth-1)]
          "
          title={`${Math.round(node.timeSpentMs / 60_000)} minutes spent`}
        >
          {Math.round(node.timeSpentMs / 60_000)}m
        </span>
      ) : null}
      {/* Invisible handles so React Flow can route edges. */}
      <Handle type="target" position={Position.Left} className="!opacity-0" />
      <Handle type="source" position={Position.Right} className="!opacity-0" />
    </div>
  );
}

export const ConceptNode = memo(ConceptNodeBase);
