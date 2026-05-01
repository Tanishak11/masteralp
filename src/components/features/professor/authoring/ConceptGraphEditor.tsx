"use client";

import { useState } from "react";
import Link from "next/link";
import { GitBranch, ArrowRight, Layers } from "lucide-react";

/**
 * UX Wave 4 — concept-graph editor entry card.
 *
 * Drag-drop prerequisite editing happens in the existing
 * /professor/courses/[id]/taxonomy surface; this card is the entry
 * point + a calm summary of the current graph (concept count + edge
 * count). The full editor lands inside that page.
 */

type Props = {
  courseId: string;
  conceptCount: number;
  edgeCount: number;
};

export function ConceptGraphEditor({ courseId, conceptCount, edgeCount }: Props) {
  const [hover, setHover] = useState(false);
  return (
    <Link
      href={`/professor/courses/${courseId}/taxonomy`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="group block rounded-card border border-border bg-card p-5 shadow-depth-1 hover:shadow-depth-2 transition-shadow ease-snap"
    >
      <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted flex items-center gap-1.5">
        <GitBranch className="h-3 w-3 text-momentum-deep" />
        Concept graph editor
      </p>
      <h3 className="mt-1 text-base font-bold tracking-tight text-ink-strong">
        Drag prerequisites
      </h3>
      <p className="mt-1 text-xs text-ink-muted leading-snug">
        Atlas's planner uses your prerequisite graph to pick warmup
        concepts. Drag-drop edits stay live; the planner re-reads the
        graph on its next tick.
      </p>
      <div className="mt-4 flex items-center gap-3 text-[12px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <Layers className="h-3 w-3" />
          <span className="font-mono font-bold text-ink-strong">{conceptCount}</span>
          concept{conceptCount === 1 ? "" : "s"}
        </span>
        <span className="opacity-50">·</span>
        <span className="font-mono">
          <span className="font-bold text-ink-strong">{edgeCount}</span>{" "}
          prerequisite{edgeCount === 1 ? "" : "s"}
        </span>
        <span className="ml-auto inline-flex items-center gap-1 text-thinking font-semibold">
          Open editor
          <ArrowRight className={`h-3 w-3 transition-transform ${hover ? "translate-x-0.5" : ""}`} />
        </span>
      </div>
    </Link>
  );
}
