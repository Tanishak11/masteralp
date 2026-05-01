"use client";

import { useState } from "react";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { EvidenceSheet, type EvidenceItem } from "./EvidenceSheet";

/**
 * UX Wave 4 — concepts at risk stacked list with urgency tinting.
 */

export type ConceptAtRiskRow = {
  conceptId: string;
  conceptName: string;
  avgPKnown: number;
  pctBelowProficient: number;
  nextExamId: string | null;
  nextExamTitle: string | null;
};

export function ConceptsAtRiskList({ concepts }: { concepts: ConceptAtRiskRow[] }) {
  const [open, setOpen] = useState(false);
  const sorted = [...concepts].sort((a, b) => a.avgPKnown - b.avgPKnown);
  const top = sorted.slice(0, 5);
  return (
    <>
      <article className="rounded-card border border-border bg-card p-5 shadow-depth-1">
        <header className="flex items-center justify-between gap-2 mb-3">
          <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
            <AlertTriangle className="h-3 w-3 text-momentum-deep" />
            Concepts at risk
          </p>
          {sorted.length > top.length && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="text-[11px] font-semibold text-thinking hover:text-thinking/80 inline-flex items-center gap-1"
            >
              See all {sorted.length} <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </header>
        <ul className="space-y-2">
          {top.length === 0 ? (
            <li className="text-xs text-ink-muted">All concepts above proficiency. Nice work.</li>
          ) : (
            top.map((c) => {
              const tier =
                c.avgPKnown < 0.5
                  ? "bg-destructive/10 text-destructive border-destructive/30"
                  : c.avgPKnown < 0.7
                    ? "bg-momentum-soft text-momentum-deep border-momentum/30"
                    : "bg-summit-soft text-summit border-summit/30";
              return (
                <li
                  key={c.conceptId}
                  className="flex items-start gap-3 rounded-tile border border-border bg-card p-3 hover:shadow-depth-1 transition-shadow"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-ink-strong truncate">
                      {c.conceptName}
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-muted font-mono">
                      μ pKnown {(c.avgPKnown * 100).toFixed(0)}% ·{" "}
                      {(c.pctBelowProficient * 100).toFixed(0)}% below proficient
                    </p>
                    {c.nextExamTitle && (
                      <p className="text-[10px] text-ink-subtle mt-0.5">
                        next exam: {c.nextExamTitle}
                      </p>
                    )}
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      "rounded-pill text-[10px] font-bold uppercase tracking-widest shrink-0",
                      tier,
                    )}
                  >
                    {(c.avgPKnown * 100).toFixed(0)}%
                  </Badge>
                </li>
              );
            })
          )}
        </ul>
      </article>
      <EvidenceSheet
        open={open}
        onOpenChange={setOpen}
        title="Concepts at risk"
        subtitle="Sorted by lowest cohort pKnown"
        items={sorted.map<EvidenceItem>((c) => ({
          id: c.conceptId,
          label: c.conceptName,
          detail: `${(c.avgPKnown * 100).toFixed(0)}% mean · ${(c.pctBelowProficient * 100).toFixed(0)}% below proficient${c.nextExamTitle ? ` · next: ${c.nextExamTitle}` : ""}`,
          rightChip: `${(c.avgPKnown * 100).toFixed(0)}%`,
        }))}
      />
    </>
  );
}
