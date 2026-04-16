"use client";

import { cn } from "@/lib/utils";
import type { ConceptForgettingRisk, MemoryState } from "@/lib/services/forgetting-risk";

interface MemoryRadarProps {
  concepts: ConceptForgettingRisk[];
  onConceptClick?: (conceptName: string) => void;
}

const STATE_STYLE: Record<MemoryState, {
  label: string;
  dot: string;
  row: string;
  badge: string;
}> = {
  strong: {
    label: "Strong",
    dot: "bg-emerald-500",
    row: "hover:bg-emerald-50/50 dark:hover:bg-emerald-950/10",
    badge: "text-emerald-600 dark:text-emerald-400",
  },
  fragile: {
    label: "Fading",
    dot: "bg-amber-500",
    row: "hover:bg-amber-50/50 dark:hover:bg-amber-950/10",
    badge: "text-amber-600 dark:text-amber-400",
  },
  decaying: {
    label: "Needs review",
    dot: "bg-rose-400",
    row: "hover:bg-rose-50/30 dark:hover:bg-rose-950/10",
    badge: "text-rose-500 dark:text-rose-400",
  },
  misunderstood: {
    label: "Misunderstood",
    dot: "bg-amber-500",
    row: "hover:bg-amber-50/50 dark:hover:bg-amber-950/10",
    badge: "text-amber-600 dark:text-amber-400",
  },
  never_learned: {
    label: "Not started",
    dot: "bg-muted-foreground/30",
    row: "",
    badge: "text-muted-foreground",
  },
};

export function MemoryRadar({ concepts, onConceptClick }: MemoryRadarProps) {
  if (concepts.length === 0) return null;

  // Group by state, sorted by urgency
  const grouped = groupByState(concepts);
  const needsAttention = concepts.filter(
    (c) => c.memoryState === "decaying" || c.memoryState === "misunderstood",
  );

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="text-sm font-medium">Memory</h2>
        <span className="text-xs text-muted-foreground">
          {concepts.filter((c) => c.memoryState === "strong").length} of{" "}
          {concepts.length} strong
        </span>
      </div>

      {/* Summary bar — visual overview of all concepts */}
      <div className="flex h-2 rounded-full overflow-hidden bg-muted/50">
        {(["strong", "fragile", "decaying", "misunderstood", "never_learned"] as MemoryState[]).map(
          (state) => {
            const count = grouped[state]?.length ?? 0;
            if (count === 0) return null;
            const pct = (count / concepts.length) * 100;
            return (
              <div
                key={state}
                className={cn("h-full transition-all", STATE_STYLE[state].dot)}
                style={{ width: `${pct}%` }}
              />
            );
          },
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 px-1">
        {(["strong", "fragile", "decaying", "misunderstood", "never_learned"] as MemoryState[]).map(
          (state) => {
            const count = grouped[state]?.length ?? 0;
            if (count === 0) return null;
            return (
              <span key={state} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className={cn("h-2 w-2 rounded-full", STATE_STYLE[state].dot)} />
                {STATE_STYLE[state].label} ({count})
              </span>
            );
          },
        )}
      </div>

      {/* Concept list — only show ones needing attention, or top 8 */}
      {needsAttention.length > 0 && (
        <div className="rounded-lg border border-border/40 bg-card divide-y divide-border/40">
          {needsAttention.slice(0, 6).map((concept) => {
            const style = STATE_STYLE[concept.memoryState];
            const daysSince = Math.round(concept.hoursSinceLastSuccess / 24);
            return (
              <button
                key={concept.conceptId}
                onClick={() => onConceptClick?.(concept.conceptName)}
                className={cn(
                  "flex items-center gap-3 w-full px-4 py-3 text-left transition-colors",
                  style.row,
                )}
              >
                <span className={cn("h-2 w-2 rounded-full shrink-0", style.dot)} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{concept.conceptName}</p>
                  <p className="text-xs text-muted-foreground">
                    {Math.round(concept.retention * 100)}% retained
                    {daysSince > 0 && ` · ${daysSince}d ago`}
                  </p>
                </div>
                <span className={cn("text-xs font-medium shrink-0", style.badge)}>
                  {style.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function groupByState(
  concepts: ConceptForgettingRisk[],
): Record<MemoryState, ConceptForgettingRisk[]> {
  const result: Record<string, ConceptForgettingRisk[]> = {};
  for (const c of concepts) {
    (result[c.memoryState] ??= []).push(c);
  }
  return result as Record<MemoryState, ConceptForgettingRisk[]>;
}
