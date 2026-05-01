"use client";

import { AlertTriangle, AlertCircle, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ConceptAtRisk } from "@/lib/types/cohort";

/**
 * Phase 13 — concepts-at-risk stacked list. High severity = exam <14d
 * + ≥25% of cohort below proficient. Items are sorted by severity then
 * lowest avgPKnown.
 */
export function ConceptsAtRisk({ concepts }: { concepts: ConceptAtRisk[] }) {
  if (concepts.length === 0) {
    return (
      <Card>
        <Title>Concepts at risk</Title>
        <p className="text-xs text-muted-foreground">
          Nothing flagged. Cohort BKT averages all stayed above 0.6 this week.
        </p>
      </Card>
    );
  }
  return (
    <Card>
      <Title>Concepts at risk</Title>
      <ul className="space-y-1.5">
        {concepts.slice(0, 8).map((c) => (
          <li key={c.conceptId}>
            <Row concept={c} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Row({ concept }: { concept: ConceptAtRisk }) {
  const Icon =
    concept.severity === "high"
      ? AlertTriangle
      : concept.severity === "medium"
        ? AlertCircle
        : Info;
  const color =
    concept.severity === "high"
      ? "text-rose-500"
      : concept.severity === "medium"
        ? "text-amber-500"
        : "text-muted-foreground";
  return (
    <div className="flex items-center gap-2 text-xs">
      <Icon className={cn("h-3.5 w-3.5 shrink-0", color)} />
      <div className="flex-1 min-w-0">
        <p className="font-medium truncate">{concept.conceptName}</p>
        {concept.nextExamTitle && concept.daysUntilExam !== null && (
          <p className="text-[10px] text-muted-foreground truncate">
            {concept.nextExamTitle} · {concept.daysUntilExam}d
          </p>
        )}
      </div>
      <div className="flex flex-col items-end leading-tight">
        <span className="font-mono tabular-nums">
          {(concept.avgPKnown * 100).toFixed(0)}%
        </span>
        <span className="text-[10px] text-muted-foreground tabular-nums">
          {(concept.pctBelowProficient * 100).toFixed(0)}% &lt;0.6
        </span>
      </div>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border/40 bg-card p-4 space-y-2.5">
      {children}
    </div>
  );
}

function Title({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">
      {children}
    </p>
  );
}
