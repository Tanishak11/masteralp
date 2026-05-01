"use client";

import { useState, useMemo } from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { EvidenceSheet, type EvidenceItem } from "./EvidenceSheet";

/**
 * UX Wave 4 — misconception tag cloud.
 *
 * Each label scales by the number of students it touches. Click → drill
 * sheet showing every cluster + the anonymized student IDs.
 */

export type MisconceptionClusterRow = {
  id: string;
  label: string;
  anonStudentIds: string[];
  centroidConceptId: string | null;
};

export function MisconceptionTagCloud({ clusters }: { clusters: MisconceptionClusterRow[] }) {
  const [open, setOpen] = useState(false);
  const sorted = useMemo(
    () => [...clusters].sort((a, b) => b.anonStudentIds.length - a.anonStudentIds.length),
    [clusters],
  );
  const max = Math.max(1, ...sorted.map((c) => c.anonStudentIds.length));
  return (
    <>
      <article className="rounded-card border border-border bg-card p-5 shadow-depth-1 min-h-[210px]">
        <header className="flex items-center justify-between gap-2 mb-3">
          <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
            <Sparkles className="h-3 w-3 text-momentum-deep" />
            Misconceptions trending
          </p>
          {sorted.length > 0 && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="text-[11px] font-semibold text-thinking hover:text-thinking/80"
            >
              Drill in →
            </button>
          )}
        </header>
        {sorted.length === 0 ? (
          <p className="text-xs text-ink-muted">
            No misconceptions clustered yet — Atlas needs more student
            sessions to find shared confusion patterns.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {sorted.slice(0, 14).map((c) => {
              const t = c.anonStudentIds.length / max;
              const tint =
                t > 0.66
                  ? "bg-destructive/15 text-destructive border-destructive/30"
                  : t > 0.33
                    ? "bg-momentum-soft text-momentum-deep border-momentum/30"
                    : "bg-thinking-soft text-thinking border-thinking/30";
              const fontSize = 11 + t * 8;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setOpen(true)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-pill border px-3 py-1 font-semibold transition-all ease-snap hover:shadow-depth-1",
                    tint,
                  )}
                  style={{ fontSize: `${fontSize}px` }}
                >
                  {c.label}
                  <span className="font-mono opacity-70">·{c.anonStudentIds.length}</span>
                </button>
              );
            })}
          </div>
        )}
      </article>
      <EvidenceSheet
        open={open}
        onOpenChange={setOpen}
        title="Trending misconceptions"
        subtitle={`${sorted.length} cluster${sorted.length === 1 ? "" : "s"} · sized by student count`}
        items={sorted.map<EvidenceItem>((c) => ({
          id: c.id,
          label: c.label,
          detail: `${c.anonStudentIds.length} student${c.anonStudentIds.length === 1 ? "" : "s"} affected${c.centroidConceptId ? ` · centroid concept ${c.centroidConceptId.slice(-6)}` : ""}`,
          rightChip: `${c.anonStudentIds.length}`,
        }))}
      />
    </>
  );
}
