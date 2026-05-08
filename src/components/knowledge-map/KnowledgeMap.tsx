"use client";

import "@xyflow/react/dist/style.css";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  type Edge as RFEdge,
  type Node as RFNode,
  type NodeMouseHandler,
  type ReactFlowInstance,
} from "@xyflow/react";

import type { KnowledgeMapData, MapNode } from "@/lib/types/path";

import { ConceptNode } from "./ConceptNode";
import { ConceptSheet } from "./ConceptSheet";
import { PrereqEdge } from "./PrereqEdge";
import { type LayoutMode, withLayoutMode } from "./layoutEngine";

/**
 * KnowledgeMap — React Flow shell rendering the concept DAG.
 *
 * Plan §4.5: every topic, every prereq edge, every exam-coverage glow
 * laid out as one calm diagram of the course.
 *
 * Behavior in this MVP:
 * - Auto-layout on mount via dagre (left-to-right ranks).
 * - Tap a node → opens the ConceptSheet side panel + lights its
 *   prereq edges (the chain of arrows leading INTO the tapped node).
 * - Pan/zoom via React Flow defaults; controls in the bottom-left.
 *
 * The Time-axis lens + Focus Walk mode are P24 (Pillar 7).
 */

const NODE_TYPES = { concept: ConceptNode };
const EDGE_TYPES = { prereq: PrereqEdge };

export function KnowledgeMap({
  data,
  courseId,
  layoutMode = "prereq",
}: {
  data: KnowledgeMapData;
  courseId: string;
  layoutMode?: LayoutMode;
}) {
  const positionedNodes: MapNode[] = useMemo(
    () => withLayoutMode(data.nodes, data.edges, layoutMode),
    [data.nodes, data.edges, layoutMode],
  );

  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(
    null,
  );
  const [sheetOpen, setSheetOpen] = useState(false);

  // Build the React Flow node + edge arrays from the typed payload.
  const rfNodes: RFNode[] = useMemo(
    () =>
      positionedNodes.map((n) => ({
        id: n.id,
        type: "concept",
        position: n.position ?? { x: 0, y: 0 },
        data: n as unknown as Record<string, unknown>,
        selected: n.id === selectedConceptId,
        draggable: false,
      })),
    [positionedNodes, selectedConceptId],
  );

  // In time-axis mode the prereq DAG no longer drives the layout, so
  // edges crisscross. Hide them entirely — the time view is a different
  // question ("where did my attention go?") and the edges only add noise.
  const rfEdges: RFEdge[] = useMemo(
    () =>
      layoutMode === "time"
        ? []
        : data.edges.map((e) => {
            const isLit =
              selectedConceptId !== null &&
              (e.targetId === selectedConceptId || e.sourceId === selectedConceptId);
            return {
              id: e.id,
              source: e.sourceId,
              target: e.targetId,
              type: "prereq",
              selected: isLit,
            };
          }),
    [data.edges, selectedConceptId, layoutMode],
  );

  const onNodeClick: NodeMouseHandler = useCallback((_evt, n) => {
    setSelectedConceptId(n.id);
    setSheetOpen(true);
  }, []);

  // Animate the camera to the new bounding box whenever the visible
  // subset (filter chip change) or the layout mode changes. Skips the
  // first run because <ReactFlow fitView> already handles the initial
  // mount — and the instance ref isn't populated yet on first render.
  const rfInstanceRef = useRef<ReactFlowInstance | null>(null);
  const skippedInitialFitRef = useRef(false);
  useEffect(() => {
    if (!skippedInitialFitRef.current) {
      skippedInitialFitRef.current = true;
      return;
    }
    const rf = rfInstanceRef.current;
    if (!rf) return;
    rf.fitView({ padding: 0.2, maxZoom: 1.2, duration: 600 });
  }, [rfNodes.length, layoutMode]);

  const selectedNode = useMemo(
    () => positionedNodes.find((n) => n.id === selectedConceptId) ?? null,
    [positionedNodes, selectedConceptId],
  );

  return (
    <>
      <div
        className="
          relative h-[calc(100vh-180px)] w-full overflow-hidden
          rounded-2xl border border-border bg-[var(--surface-canvas,white)]
        "
      >
        <ReactFlow
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          fitView
          fitViewOptions={{ padding: 0.2, maxZoom: 1.2 }}
          onNodeClick={onNodeClick}
          onInit={(rf) => {
            rfInstanceRef.current = rf;
          }}
          minZoom={0.4}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
          panOnDrag
          zoomOnScroll
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={32}
            size={1}
            // 2026-05 audit P1-10: bumped from /30 to /50 for readability.
            className="text-muted-foreground/50"
          />
          <Controls
            showInteractive={false}
            position="bottom-left"
            className="
              !bg-transparent !shadow-none
              [&>button]:!border-border
              [&>button]:!bg-[var(--surface-elevated,white)]
            "
          />
        </ReactFlow>
      </div>

      <ConceptSheet
        node={selectedNode}
        data={data}
        open={sheetOpen}
        onOpenChange={(open) => {
          setSheetOpen(open);
          if (!open) setSelectedConceptId(null);
        }}
        courseId={courseId}
      />
    </>
  );
}
