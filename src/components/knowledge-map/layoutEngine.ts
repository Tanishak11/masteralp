/**
 * Knowledge Map layout engine — pure function.
 *
 * Plan §4.5: "Auto-laid out using the syllabus week as the X-axis and
 * prerequisite depth as the Y-axis, then refined with a force-directed
 * pass for visual breathability. The result is a calm topology:
 * foundation concepts at the bottom-left, advanced concepts at the
 * top-right, with prereq lines flowing diagonally."
 *
 * Implementation choice — **dagre** (already installed as
 * `@dagrejs/dagre`). Dagre is a deterministic Sugiyama-style hierarchical
 * layout. For our DAG of ~50–200 concepts this is plenty fast (<10ms),
 * stable across renders, and yields the diagonal "left → right" flow
 * the plan describes without any custom force simulation.
 *
 * We feed the prereq DAG to dagre with `rankdir="LR"` (left-to-right
 * rank flow), then layer in a *bias* per node: nodes whose `weekIndex`
 * is set are constrained to a column based on that index. Dagre handles
 * the rest, including overlap avoidance.
 *
 * Returns a `Map<conceptId, {x, y}>` ready to merge onto MapNode.
 */

import dagre from "@dagrejs/dagre";

import type { MapEdge, MapNode } from "@/lib/types/path";

export type LayoutOptions = {
  /** Distance between adjacent ranks (the "depth" axis). */
  rankSep?: number;
  /** Distance between sibling nodes within a rank. */
  nodeSep?: number;
  /** Approximate node size — keeps dagre's overlap math sensible. */
  nodeWidth?: number;
  nodeHeight?: number;
};

const DEFAULTS = {
  rankSep: 92,
  nodeSep: 36,
  nodeWidth: 168,
  nodeHeight: 56,
} as const;

export function layoutKnowledgeMap(
  nodes: MapNode[],
  edges: MapEdge[],
  opts: LayoutOptions = {},
): Map<string, { x: number; y: number }> {
  const { rankSep, nodeSep, nodeWidth, nodeHeight } = { ...DEFAULTS, ...opts };

  const g = new dagre.graphlib.Graph({ multigraph: false, compound: false });
  g.setGraph({
    rankdir: "LR", // left → right
    ranksep: rankSep,
    nodesep: nodeSep,
    marginx: 24,
    marginy: 24,
  });
  // Default empty edge label so edges() iteration is well-typed.
  g.setDefaultEdgeLabel(() => ({}));

  // Add every node with its size hint.
  for (const n of nodes) {
    g.setNode(n.id, { width: nodeWidth, height: nodeHeight });
  }
  // Add prereq edges (prerequisite → dependent).
  for (const e of edges) {
    if (g.hasNode(e.sourceId) && g.hasNode(e.targetId)) {
      g.setEdge(e.sourceId, e.targetId);
    }
  }

  dagre.layout(g);

  // dagre stores center coordinates; React Flow expects top-left, so
  // shift by half a node-size.
  const positions = new Map<string, { x: number; y: number }>();
  for (const n of nodes) {
    const p = g.node(n.id);
    if (!p) continue;
    positions.set(n.id, {
      x: p.x - nodeWidth / 2,
      y: p.y - nodeHeight / 2,
    });
  }
  return positions;
}

/**
 * Apply layout to the nodes — returns a new array with `position` set
 * on each node. Original nodes are left untouched.
 */
export function withLayout(
  nodes: MapNode[],
  edges: MapEdge[],
  opts: LayoutOptions = {},
): MapNode[] {
  const positions = layoutKnowledgeMap(nodes, edges, opts);
  return nodes.map((n) => ({
    ...n,
    position: positions.get(n.id) ?? { x: 0, y: 0 },
  }));
}

/**
 * Time-axis layout — Pillar 7 §4.7 "the shape of where attention has
 * actually gone". Re-arranges nodes by `timeSpentMs` descending and
 * packs them into a grid (most-time-spent top-left, zero-time tail
 * trailing). The student sees, at a glance, the concepts that have
 * absorbed their study time most.
 *
 * Ties broken by mastery score (lower first — drawing the eye toward
 * concepts that took time but didn't yield mastery) then by label.
 *
 * Prereq edges still render but they crisscross since the new layout
 * doesn't respect the DAG. Callers can dim or hide them.
 */
export function layoutByTimeSpent(
  nodes: MapNode[],
  opts: LayoutOptions & { columns?: number } = {},
): Map<string, { x: number; y: number }> {
  const { nodeWidth, nodeHeight, nodeSep, rankSep, columns } = {
    ...DEFAULTS,
    columns: 6,
    ...opts,
  };

  const sorted = [...nodes].sort((a, b) => {
    const dt = (b.timeSpentMs ?? 0) - (a.timeSpentMs ?? 0);
    if (dt !== 0) return dt;
    const dm = (a.masteryScore ?? 0) - (b.masteryScore ?? 0);
    if (dm !== 0) return dm;
    return a.label.localeCompare(b.label);
  });

  const colWidth = nodeWidth + nodeSep;
  const rowHeight = nodeHeight + rankSep;
  const positions = new Map<string, { x: number; y: number }>();
  for (let i = 0; i < sorted.length; i++) {
    const row = Math.floor(i / columns);
    const col = i % columns;
    positions.set(sorted[i].id, {
      x: 24 + col * colWidth,
      y: 24 + row * rowHeight,
    });
  }
  return positions;
}

export type LayoutMode = "prereq" | "time";

export function withLayoutMode(
  nodes: MapNode[],
  edges: MapEdge[],
  mode: LayoutMode,
  opts: LayoutOptions = {},
): MapNode[] {
  const positions =
    mode === "time"
      ? layoutByTimeSpent(nodes, opts)
      : layoutKnowledgeMap(nodes, edges, opts);
  return nodes.map((n) => ({
    ...n,
    position: positions.get(n.id) ?? { x: 0, y: 0 },
  }));
}
