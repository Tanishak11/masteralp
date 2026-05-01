"use client";

import { useState } from "react";
import { Sparkles, Target, BookOpen, ChevronUp, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

/**
 * UX Wave 3 — concept x-ray peel-out overlay.
 *
 * Sits at the top-right of an in-session question card. When tapped /
 * keyboard-toggled, expands to show:
 *   - the live BKT pKnown for this concept
 *   - the prereq concept that anchors this one
 *   - the retrieval citations Atlas considered when picking the question
 *
 * No backend wiring — accepts all data via props so the SessionPlayer
 * can pass through whatever the session-engine surfaces. Designed to be
 * cheap; consumes only data already on the question payload.
 */

export type ConceptXRayPayload = {
  conceptName: string;
  pKnown: number;
  standardError?: number;
  prereqName?: string | null;
  prereqPKnown?: number | null;
  /** Up to 3 retrieval source labels (e.g. "Lecture 4 §2"). */
  citations?: Array<{ label: string; chunkId: string }>;
};

type Props = {
  payload: ConceptXRayPayload;
  /** Called when the panel is opened so the parent can scroll-lock if needed. */
  onOpenChange?: (open: boolean) => void;
};

export function ConceptXRay({ payload, onOpenChange }: Props) {
  const [open, setOpen] = useState(false);
  const masteryPct = Math.round(payload.pKnown * 100);

  function toggle() {
    const next = !open;
    setOpen(next);
    onOpenChange?.(next);
  }

  return (
    <aside
      className={cn(
        "rounded-card border border-border bg-card shadow-depth-1 overflow-hidden transition-all duration-200 ease-snap",
        open ? "max-w-sm" : "max-w-[180px]",
      )}
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 p-3 text-left hover:bg-muted/30 transition-colors"
      >
        <span
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-pill shrink-0",
            payload.pKnown >= 0.85
              ? "bg-progress-soft text-progress-deep"
              : payload.pKnown >= 0.6
                ? "bg-summit-soft text-summit"
                : "bg-momentum-soft text-momentum-deep",
          )}
        >
          <Sparkles className="h-3.5 w-3.5" strokeWidth={2.4} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
            Atlas x-ray
          </p>
          <p className="text-[13px] font-bold text-ink-strong tabular-nums truncate">
            {masteryPct}%{" "}
            <span className="text-ink-muted font-normal text-[11px]">
              {payload.conceptName}
            </span>
          </p>
        </div>
        {open ? (
          <ChevronUp className="h-3.5 w-3.5 text-ink-muted" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
        )}
      </button>

      {open && (
        <div className="border-t border-border p-3 space-y-3 bg-surface-warm">
          {/* Mastery meter */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-ink-muted">
              <span className="inline-flex items-center gap-1">
                <Target className="h-3 w-3" />
                Live BKT
              </span>
              <span className="font-mono">
                {masteryPct}%
                {typeof payload.standardError === "number" && (
                  <span className="text-ink-subtle">
                    {" "}±{Math.round(payload.standardError * 100)}%
                  </span>
                )}
              </span>
            </div>
            <div className="h-1.5 rounded-pill bg-muted overflow-hidden">
              <div
                className="h-full bg-progress"
                style={{ width: `${masteryPct}%` }}
              />
            </div>
          </div>

          {/* Prereq anchor */}
          {payload.prereqName && (
            <div className="rounded-tile bg-card border border-border p-2.5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                Anchored by
              </p>
              <p className="mt-0.5 text-sm font-medium text-ink-strong">
                {payload.prereqName}
              </p>
              {typeof payload.prereqPKnown === "number" && (
                <p className="text-[11px] text-ink-muted font-mono">
                  prereq pKnown {Math.round(payload.prereqPKnown * 100)}%
                </p>
              )}
            </div>
          )}

          {/* Citations */}
          {payload.citations && payload.citations.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                Retrieval sources
              </p>
              <div className="flex flex-wrap gap-1">
                {payload.citations.slice(0, 3).map((c) => (
                  <Badge
                    key={c.chunkId}
                    variant="outline"
                    className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-thinking/30 bg-thinking-soft text-thinking gap-1"
                  >
                    <BookOpen className="h-2.5 w-2.5" />
                    {c.label}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          <p className="text-[10px] text-ink-subtle leading-relaxed">
            X-ray surfaces the live BKT estimate, the prereq Atlas anchored
            to, and which course chunks the question draws from.
          </p>
        </div>
      )}
    </aside>
  );
}
