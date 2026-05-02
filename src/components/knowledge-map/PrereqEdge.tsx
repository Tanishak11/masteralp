"use client";

import { BaseEdge, getBezierPath, type EdgeProps } from "@xyflow/react";

/**
 * PrereqEdge — custom React Flow edge.
 *
 * Plan §4.5: "Edges (prereq lines) are hidden by default to avoid
 * noise. Hover or focus a node → its prereq chain lights up."
 *
 * Implementation:
 * - Bezier path (soft curve, no labels).
 * - Default opacity 0.10 — so the line shape is just-perceivable
 *   (a hint of structure) without being noisy.
 * - When the parent canvas marks an edge `selected`, opacity rises to
 *   0.85 with a thicker stroke and the accent color.
 */
export function PrereqEdge({
  sourceX,
  sourceY,
  targetX,
  targetY,
  selected,
}: EdgeProps) {
  const [path] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
  });
  return (
    <BaseEdge
      path={path}
      style={{
        stroke: selected
          ? "var(--accent-momentum, #FF9600)"
          : "currentColor",
        strokeWidth: selected ? 1.75 : 1,
        opacity: selected ? 0.85 : 0.1,
        transition:
          "opacity 200ms var(--motion-ease, cubic-bezier(0.4,0,0.2,1)), stroke 200ms",
      }}
    />
  );
}
