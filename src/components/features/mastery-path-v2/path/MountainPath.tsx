"use client";

import dagre from "@dagrejs/dagre";
import { useMemo } from "react";
import { MountainNode } from "./MountainNode";
import { SummitFlag } from "./SummitFlag";

type Node = {
  id: string;
  name: string;
  mastery: number;
  isToday: boolean;
  isMastered: boolean;
};
type Edge = { from: string; to: string };

interface Props {
  nodes: Node[];
  edges: Edge[];
  projectedGrade: { score: number; label: string };
}

const NODE_W = 56;
const NODE_H = 56;
const VIEW_H = 360;
const MARGIN_X = 60;
const MARGIN_Y = 40;

export function MountainPath({ nodes, edges, projectedGrade }: Props) {
  const layout = useMemo(() => {
    if (nodes.length === 0) return null;

    const g = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));
    g.setGraph({ rankdir: "LR", nodesep: 60, ranksep: 90, marginx: MARGIN_X, marginy: MARGIN_Y });
    nodes.forEach((n) => g.setNode(n.id, { width: NODE_W, height: NODE_H }));
    edges.forEach((e) => {
      if (g.hasNode(e.from) && g.hasNode(e.to)) g.setEdge(e.from, e.to);
    });

    // When there are no edges, dagre stacks everything vertically. Spread
    // them along x manually so the ridge has horizontal extent.
    if (edges.length === 0) {
      const stride = NODE_W + 60;
      nodes.forEach((n, i) => g.setNode(n.id, { width: NODE_W, height: NODE_H, x: MARGIN_X + i * stride, y: MARGIN_Y + NODE_H / 2 }));
      const totalW = MARGIN_X * 2 + nodes.length * stride;
      const positioned = nodes.map((n, i) => {
        const x = MARGIN_X + i * stride + NODE_W / 2;
        const t = nodes.length === 1 ? 0.5 : i / (nodes.length - 1);
        const ridgeY = VIEW_H - Math.sin(t * Math.PI) * (VIEW_H * 0.55) - 50;
        return { ...n, x, y: ridgeY };
      });
      return { positioned, totalW, edgeLines: [] as { x1: number; y1: number; x2: number; y2: number }[] };
    }

    dagre.layout(g);
    const totalW = g.graph().width ?? 800;
    const totalH = g.graph().height ?? 200;

    const positioned = nodes.map((n) => {
      const node = g.node(n.id);
      const t = totalW <= 0 ? 0 : node.x / totalW;
      const ridgeY = VIEW_H - Math.sin(t * Math.PI) * (VIEW_H * 0.55) - 50;
      const blendedY = ridgeY + (node.y - totalH / 2) * 0.25;
      return { ...n, x: node.x, y: blendedY };
    });

    const positionedById = new Map(positioned.map((p) => [p.id, p]));
    const edgeLines = edges
      .map((e) => {
        const a = positionedById.get(e.from);
        const b = positionedById.get(e.to);
        if (!a || !b) return null;
        return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
      })
      .filter((e): e is { x1: number; y1: number; x2: number; y2: number } => !!e);

    return { positioned, totalW, edgeLines };
  }, [nodes, edges]);

  if (!layout) {
    return (
      <div className="flex h-[360px] items-center justify-center text-sm text-muted-foreground">
        No concepts mapped yet — Path will populate after your first session.
      </div>
    );
  }

  const ridgePath = buildRidge(layout.totalW, VIEW_H);
  const summitX = layout.totalW / 2;
  const summitY = VIEW_H - VIEW_H * 0.55 - 50 - 20;

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${layout.totalW} ${VIEW_H}`}
        className="block min-w-full"
        style={{ height: VIEW_H }}
        role="img"
        aria-label="Mastery path mountain visualization"
      >
        <defs>
          <linearGradient id="mountain-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--muted))" stopOpacity="0.6" />
            <stop offset="100%" stopColor="hsl(var(--background))" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={ridgePath} fill="url(#mountain-fill)" stroke="hsl(var(--border))" strokeWidth={1.5} />

        {layout.edgeLines.map((e, i) => (
          <line
            key={i}
            x1={e.x1}
            y1={e.y1}
            x2={e.x2}
            y2={e.y2}
            stroke="hsl(var(--muted-foreground))"
            strokeWidth={1}
            strokeDasharray="4 4"
            opacity={0.5}
          />
        ))}

        <SummitFlag x={summitX} y={summitY} score={projectedGrade.score} label={projectedGrade.label} />

        {layout.positioned.map((n) => (
          <MountainNode key={n.id} node={n} />
        ))}
      </svg>
    </div>
  );
}

function buildRidge(width: number, height: number): string {
  const samples = 40;
  const points: string[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const x = t * width;
    const y = height - Math.sin(t * Math.PI) * (height * 0.55) - 30;
    points.push(`${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  points.push(`L ${width} ${height}`, `L 0 ${height}`, "Z");
  return points.join(" ");
}
