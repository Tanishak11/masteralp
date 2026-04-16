"use client";

import { useRef, useEffect } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Lock, Star, AlertTriangle, Loader2 } from "lucide-react";
import { useConceptGraph } from "@/hooks/use-concept-graph";
import { useStartSession } from "@/hooks/use-session";
import { useRouter } from "next/navigation";
import type { ConceptNode, ConceptNodeState } from "@/lib/services/concept-graph";
import { Button } from "@/components/ui/button";

const STATE_COLORS: Record<ConceptNodeState, { bg: string; border: string; text: string; ring: string }> = {
  locked: { bg: "bg-muted", border: "border-muted-foreground/20", text: "text-muted-foreground/40", ring: "" },
  available: { bg: "bg-card", border: "border-primary/40", text: "text-foreground", ring: "ring-primary/10" },
  learning: { bg: "bg-primary/10", border: "border-primary", text: "text-primary", ring: "ring-primary/20" },
  mastered: { bg: "bg-emerald-100 dark:bg-emerald-900/30", border: "border-emerald-500", text: "text-emerald-700 dark:text-emerald-400", ring: "" },
  needs_review: { bg: "bg-red-50 dark:bg-red-900/20", border: "border-red-400", text: "text-red-600 dark:text-red-400", ring: "ring-red-200" },
  overconfident: { bg: "bg-amber-50 dark:bg-amber-900/20", border: "border-amber-400", text: "text-amber-600 dark:text-amber-400", ring: "ring-amber-200" },
};

function NodeIcon({ state }: { state: ConceptNodeState }) {
  switch (state) {
    case "locked": return <Lock className="h-3 w-3" />;
    case "mastered": return <Star className="h-3 w-3" />;
    case "needs_review":
    case "overconfident": return <AlertTriangle className="h-3 w-3" />;
    default: return null;
  }
}

function ConceptNodeEl({
  node,
  isCurrentPosition,
  isCheckpoint,
  onStart,
}: {
  node: ConceptNode;
  isCurrentPosition: boolean;
  isCheckpoint: boolean;
  onStart: (name: string) => void;
}) {
  const colors = STATE_COLORS[node.state];
  const clickable = node.state !== "locked" && node.state !== "mastered";

  return (
    <div className="flex flex-col items-center gap-1.5 relative group">
      {/* Pulsing ring for current position */}
      {isCurrentPosition && (
        <motion.div
          animate={{ scale: [1, 1.3, 1], opacity: [0.5, 0, 0.5] }}
          transition={{ duration: 2, repeat: Infinity }}
          className="absolute -inset-2 rounded-full bg-primary/20"
        />
      )}

      <button
        type="button"
        disabled={!clickable}
        onClick={() => clickable && onStart(node.name)}
        className={cn(
          "relative flex items-center justify-center rounded-full border-2 transition-all",
          isCheckpoint ? "h-12 w-12" : "h-10 w-10",
          colors.bg, colors.border, colors.text,
          clickable && "cursor-pointer hover:scale-110 hover:shadow-md",
          clickable && colors.ring && `ring-2 ${colors.ring}`,
          !clickable && node.state === "locked" && "cursor-not-allowed",
          !clickable && node.state === "mastered" && "cursor-default shadow-emerald-200/50 dark:shadow-emerald-900/50 shadow-md",
          node.state === "needs_review" && "animate-pulse",
        )}
      >
        <NodeIcon state={node.state} />
        {node.state === "learning" && (
          <span className="text-[10px] font-bold">{node.mastery}%</span>
        )}
        {node.state === "available" && (
          <span className="text-[10px] font-bold">GO</span>
        )}
        {/* Green glow for mastered nodes */}
        {node.state === "mastered" && (
          <span className="absolute inset-0 rounded-full bg-emerald-400/20 dark:bg-emerald-400/10 blur-sm -z-10" />
        )}
      </button>

      {/* Label */}
      <span
        className={cn(
          "text-[10px] font-medium text-center max-w-[72px] truncate",
          node.state === "locked" ? "text-muted-foreground/40" : "text-muted-foreground",
        )}
      >
        {node.name}
      </span>

      {/* Hover tooltip */}
      {clickable && (
        <div className="absolute bottom-full mb-2 hidden group-hover:block z-20">
          <div className="rounded-lg border bg-popover p-3 shadow-lg text-xs min-w-[160px]">
            <p className="font-semibold text-foreground mb-1">{node.name}</p>
            <p className="text-muted-foreground">Mastery: {node.mastery}%</p>
            <p className="text-muted-foreground">~{node.estimatedMinutes} min</p>
            <Button size="sm" className="mt-2 w-full text-xs h-7" onClick={() => onStart(node.name)}>
              Start Session
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

interface ConceptPathProps {
  courseId: string;
  maxNodes?: number;
}

export function ConceptPath({ courseId, maxNodes }: ConceptPathProps) {
  const { data: graph, isLoading } = useConceptGraph(courseId);
  const startSession = useStartSession();
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to current position
  useEffect(() => {
    if (!graph?.currentPosition || !scrollRef.current) return;
    const currentIdx = graph.nodes.findIndex((n) => n.id === graph.currentPosition);
    if (currentIdx >= 0) {
      const nodeWidth = 88; // approx px per node + gap
      scrollRef.current.scrollLeft = Math.max(0, (currentIdx - 2) * nodeWidth);
    }
  }, [graph?.currentPosition, graph?.nodes]);

  const handleStart = async (topicName: string) => {
    try {
      const state = await startSession.mutateAsync({ topicName, courseId });
      router.push(`/student/study-plan/session/${state.id}`);
    } catch { /* error handled by mutation */ }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!graph || graph.nodes.length === 0) {
    return (
      <div className="py-6 text-center text-sm text-muted-foreground">
        No concepts mapped yet. Concepts will appear as your course content is analyzed.
      </div>
    );
  }

  // If maxNodes is set, show a window around the current position
  let displayNodes = graph.nodes;
  if (maxNodes && graph.nodes.length > maxNodes) {
    const currentIdx = graph.nodes.findIndex((n) => n.id === graph.currentPosition);
    const center = Math.max(0, currentIdx >= 0 ? currentIdx : 0);
    const half = Math.floor(maxNodes / 2);
    const start = Math.max(0, Math.min(center - half, graph.nodes.length - maxNodes));
    displayNodes = graph.nodes.slice(start, start + maxNodes);
  }

  const checkpointSet = new Set(graph.checkpoints);

  return (
    <div className="space-y-3">
      {/* Progress summary */}
      <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
        <span>{graph.masteredCount} of {graph.totalCount} concepts mastered</span>
        <span className="tabular-nums">{Math.round((graph.masteredCount / Math.max(1, graph.totalCount)) * 100)}%</span>
      </div>

      {/* Path */}
      <div
        ref={scrollRef}
        className="overflow-x-auto pb-4 -mx-2 px-2 scrollbar-thin scrollbar-thumb-border"
      >
        <div className="flex items-center gap-1 min-w-max py-4">
          {displayNodes.map((node, i) => (
            <div key={node.id} className="flex items-center">
              <ConceptNodeEl
                node={node}
                isCurrentPosition={node.id === graph.currentPosition}
                isCheckpoint={checkpointSet.has(node.id)}
                onStart={handleStart}
              />
              {i < displayNodes.length - 1 && (
                <div
                  className={cn(
                    "mx-1 h-0.5 w-6 rounded-full",
                    node.state === "mastered" ? "bg-emerald-400" : "bg-border",
                  )}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
