"use client";

import { useCallback, useEffect, useMemo } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  Controls,
  MiniMap,
  MarkerType,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import dagre from "@dagrejs/dagre";
import { Lock, CheckCircle2, AlertTriangle, Circle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useConceptGraph } from "@/hooks/use-concept-graph";
import { Skeleton } from "@/components/ui/skeleton";
import type { ConceptNodeState } from "@/lib/services/concept-graph";

// ── 2D Concept Graph ────────────────────────────────────────────────────
//
// Real DAG visualization of the course's concepts + prerequisite edges.
// Replaces the old horizontal "concept path" line.
//
// • Layout: dagre computes x/y for every node from the edges so professors
//   never have to manually place anything.
// • Nodes: custom <ConceptNode /> with color by mastery state + icon.
// • Edges: arrows point from prerequisite → dependent.
// • Interaction: click node → onSelect(conceptId) in the parent.
// • Panning, zoom, fit-to-view, and a minimap all come from ReactFlow for free.

interface ConceptGraphProps {
  courseId: string;
  selectedConceptId?: string | null;
  onSelect?: (conceptId: string) => void;
  className?: string;
}

const NODE_WIDTH = 180;
const NODE_HEIGHT = 64;

export function ConceptGraph(props: ConceptGraphProps) {
  return (
    <ReactFlowProvider>
      <ConceptGraphInner {...props} />
    </ReactFlowProvider>
  );
}

function ConceptGraphInner({
  courseId,
  selectedConceptId,
  onSelect,
  className,
}: ConceptGraphProps) {
  const { data: graph, isLoading } = useConceptGraph(courseId);

  const { layoutNodes, layoutEdges } = useMemo(() => {
    if (!graph || graph.nodes.length === 0) {
      return { layoutNodes: [] as Node[], layoutEdges: [] as Edge[] };
    }
    return computeLayout(graph, selectedConceptId ?? null, NODE_WIDTH, NODE_HEIGHT);
  }, [graph, selectedConceptId]);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(layoutNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(layoutEdges);

  // Sync layout results into ReactFlow state whenever the graph data or
  // selection changes. We intentionally let ReactFlow manage positions
  // after initial layout so drag-to-rearrange Just Works for students.
  useEffect(() => {
    setNodes(layoutNodes);
    setEdges(layoutEdges);
  }, [layoutNodes, layoutEdges, setNodes, setEdges]);

  const handleNodeClick = useCallback(
    (_e: unknown, node: Node) => {
      onSelect?.(node.id);
    },
    [onSelect],
  );

  if (isLoading) {
    return <Skeleton className={cn("h-[420px] w-full rounded-xl", className)} />;
  }

  if (!graph || graph.nodes.length === 0) {
    return (
      <div
        className={cn(
          "rounded-xl border bg-muted/20 p-12 text-center space-y-2",
          className,
        )}
      >
        <Circle className="h-10 w-10 text-muted-foreground mx-auto opacity-30" />
        <p className="text-sm font-medium">No concepts mapped yet</p>
        <p className="text-xs text-muted-foreground max-w-sm mx-auto">
          Upload course materials or ask your professor to publish a syllabus
          to unlock the concept map.
        </p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "h-[480px] w-full rounded-xl border bg-card overflow-hidden",
        className,
      )}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={handleNodeClick}
        nodeTypes={NODE_TYPES}
        fitView
        minZoom={0.25}
        maxZoom={1.5}
        proOptions={{ hideAttribution: true }}
        nodesDraggable
        nodesConnectable={false}
        elementsSelectable
      >
        <Background gap={24} size={1} className="!bg-muted/10" />
        <Controls className="!border-border !bg-card !text-foreground" />
        <MiniMap
          pannable
          zoomable
          nodeColor={(n) => nodeFillHex((n.data as NodeData).state)}
          className="!border-border !bg-background/80"
          maskColor="oklch(0 0 0 / 4%)"
        />
      </ReactFlow>
    </div>
  );
}

// ── Custom node rendering ───────────────────────────────────────────────

interface NodeData extends Record<string, unknown> {
  name: string;
  state: ConceptNodeState;
  mastery: number;
  selected?: boolean;
}

function ConceptNodeView({ data }: NodeProps) {
  const d = data as NodeData;
  const fill = nodeFillClass(d.state);
  const border = nodeBorderClass(d.state, !!d.selected);
  const icon = nodeIcon(d.state);

  return (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-all",
        "shadow-sm hover:shadow-md cursor-pointer select-none",
        fill,
        border,
      )}
      style={{ width: NODE_WIDTH, minHeight: NODE_HEIGHT }}
    >
      <div className="shrink-0">{icon}</div>
      <div className="flex-1 min-w-0">
        <p className="truncate leading-tight">{d.name}</p>
        <div className="flex items-center gap-1.5 mt-1">
          <div className="flex-1 h-1 bg-black/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-current transition-all"
              style={{ width: `${Math.round(d.mastery * 100)}%`, opacity: 0.75 }}
            />
          </div>
          <span className="text-[10px] tabular-nums opacity-70">
            {Math.round(d.mastery * 100)}%
          </span>
        </div>
      </div>
    </div>
  );
}

const NODE_TYPES = { concept: ConceptNodeView };

function nodeIcon(state: ConceptNodeState) {
  switch (state) {
    case "locked":
      return <Lock className="h-3.5 w-3.5" />;
    case "mastered":
      return <CheckCircle2 className="h-4 w-4" />;
    case "needs_review":
    case "overconfident":
      return <AlertTriangle className="h-4 w-4" />;
    default:
      return <Circle className="h-3.5 w-3.5" />;
  }
}

function nodeFillClass(state: ConceptNodeState): string {
  switch (state) {
    case "mastered":
      return "bg-success/10 text-success";
    case "needs_review":
    case "overconfident":
      return "bg-warning/10 text-warning";
    case "learning":
      return "bg-primary/10 text-primary";
    case "available":
      return "bg-card text-foreground";
    case "locked":
    default:
      return "bg-muted/40 text-muted-foreground";
  }
}

function nodeBorderClass(state: ConceptNodeState, selected: boolean): string {
  if (selected) return "border-2 border-primary";
  switch (state) {
    case "mastered":
      return "border border-success/30";
    case "needs_review":
    case "overconfident":
      return "border border-warning/30";
    case "learning":
      return "border border-primary/30";
    case "locked":
      return "border border-border/60 opacity-70";
    default:
      return "border border-border";
  }
}

function nodeFillHex(state: ConceptNodeState): string {
  // Fallback solid colors for the minimap (which uses raw hex).
  switch (state) {
    case "mastered":
      return "#16A34A";
    case "needs_review":
    case "overconfident":
      return "#F59E0B";
    case "learning":
      return "#17A2B8";
    case "available":
      return "#CBD5E1";
    case "locked":
    default:
      return "#94A3B8";
  }
}

// ── Layout ──────────────────────────────────────────────────────────────

function computeLayout(
  graph: { nodes: Array<{ id: string; name: string; mastery: number; state: ConceptNodeState }>; edges: Array<{ from: string; to: string }> },
  selectedId: string | null,
  width: number,
  height: number,
): { layoutNodes: Node[]; layoutEdges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 28, ranksep: 72, marginx: 16, marginy: 16 });

  for (const n of graph.nodes) {
    g.setNode(n.id, { width, height });
  }
  for (const e of graph.edges) {
    g.setEdge(e.from, e.to);
  }

  dagre.layout(g);

  const layoutNodes: Node[] = graph.nodes.map((n) => {
    const pos = g.node(n.id);
    return {
      id: n.id,
      type: "concept",
      position: {
        x: (pos?.x ?? 0) - width / 2,
        y: (pos?.y ?? 0) - height / 2,
      },
      data: {
        name: n.name,
        state: n.state,
        mastery: n.mastery,
        selected: n.id === selectedId,
      } satisfies NodeData,
    };
  });

  const layoutEdges: Edge[] = graph.edges.map((e, i) => ({
    id: `e${i}`,
    source: e.from,
    target: e.to,
    type: "smoothstep",
    markerEnd: { type: MarkerType.ArrowClosed, color: "var(--border)" },
    style: { stroke: "var(--border)", strokeWidth: 1.5 },
  }));

  return { layoutNodes, layoutEdges };
}
