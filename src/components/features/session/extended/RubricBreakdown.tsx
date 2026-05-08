"use client";

import { Brain, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RubricBreakdown as RubricBreakdownType } from "@/lib/types/sandbox";

/**
 * Phase 18 — per-criterion rubric breakdown surfaced post-grade.
 *
 * Renders the grader's `approachScore`, `correctnessScore`, and per-
 * criterion bars + justifications. When the Verifier flagged the grade
 * (humanReviewRequired), shows a soft "human review queued" chip.
 */
export function RubricBreakdown({ breakdown }: { breakdown: RubricBreakdownType }) {
  return (
    <div className="rounded-xl border border-border/40 bg-card px-4 py-3 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
          Rubric breakdown
        </p>
        {breakdown.humanReviewRequired && (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-3 w-3" />
            Human review queued
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <ScoreCard label="Approach" value={breakdown.approachScore} />
        <ScoreCard label="Correctness" value={breakdown.correctnessScore} />
      </div>

      {breakdown.rubricScores.length > 0 && (
        <div className="space-y-2 pt-1">
          {breakdown.rubricScores.map((r) => (
            <CriterionRow
              key={r.criterion}
              criterion={r.criterion}
              score={r.score}
              maxScore={r.maxScore}
              justification={r.justification}
            />
          ))}
        </div>
      )}

      {breakdown.feedback && (
        <div className="flex gap-2 pt-1 border-t border-border/40">
          <Brain className="h-3.5 w-3.5 text-muted-foreground shrink-0 mt-0.5" />
          <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line">
            {breakdown.feedback}
          </p>
        </div>
      )}
    </div>
  );
}

function ScoreCard({ label, value }: { label: string; value: number }) {
  const pct = Math.round(value * 100);
  const color =
    value >= 0.8
      ? "text-emerald-600 dark:text-emerald-400"
      : value >= 0.5
        ? "text-amber-600 dark:text-amber-400"
        : "text-rose-600 dark:text-rose-400";
  return (
    <div className="rounded-lg bg-muted/50 px-3 py-2">
      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">
        {label}
      </p>
      <p className={cn("text-lg font-bold", color)}>{pct}%</p>
    </div>
  );
}

function CriterionRow({
  criterion,
  score,
  maxScore,
  justification,
}: {
  criterion: string;
  score: number;
  maxScore: number;
  justification: string;
}) {
  const ratio = maxScore > 0 ? score / maxScore : 0;
  const pct = Math.round(ratio * 100);
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-medium truncate">{criterion}</span>
        <span className="font-mono text-muted-foreground tabular-nums shrink-0">
          {score.toFixed(1)} / {maxScore}
        </span>
      </div>
      <div className="h-1.5 bg-muted rounded-full overflow-hidden mt-1">
        <div
          className={cn(
            "h-full rounded-full transition-all",
            ratio >= 0.8
              ? "bg-emerald-500"
              : ratio >= 0.5
                ? "bg-amber-500"
                : "bg-rose-500",
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      {justification && (
        <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
          {justification}
        </p>
      )}
    </div>
  );
}
