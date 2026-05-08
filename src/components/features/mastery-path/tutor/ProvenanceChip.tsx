"use client";

import { Quote, BookText, Layers, Globe, AlertTriangle } from "lucide-react";

/**
 * Phase 24 — five-level provenance chip on every tutor assistant turn.
 *
 * Levels:
 *  1 — verbatim / near-verbatim from material (green solid)
 *  2 — paraphrased material (green dotted)
 *  3 — concept-anchored, no specific chunk (blue)
 *  4 — general subject knowledge (gray)
 *  5 — speculative — verify with professor/textbook (amber)
 */

export type ProvenanceLevel = 1 | 2 | 3 | 4 | 5;

const LEVEL_META: Record<
  ProvenanceLevel,
  { label: string; tooltip: string; icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  1: {
    label: "From course material",
    tooltip: "Directly grounded in your course material — verbatim or near-verbatim.",
    icon: Quote,
    className:
      "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200",
  },
  2: {
    label: "From course material",
    tooltip: "Paraphrased from your course material with a citation.",
    icon: BookText,
    className:
      "border-emerald-300 bg-emerald-50/60 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200 border-dashed",
  },
  3: {
    label: "Concept-anchored",
    tooltip: "Linked to a course concept; no specific chunk supports each claim.",
    icon: Layers,
    className:
      "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200",
  },
  4: {
    label: "General knowledge",
    tooltip: "Drawn from broad subject knowledge, not a course-specific source.",
    icon: Globe,
    className:
      "border-zinc-300 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950/30 dark:text-zinc-300",
  },
  5: {
    label: "Verify this",
    tooltip: "Atlas is uncertain. Verify against your professor or textbook before relying on this.",
    icon: AlertTriangle,
    className:
      "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200",
  },
};

export function ProvenanceChip({ level }: { level: ProvenanceLevel }) {
  const meta = LEVEL_META[level];
  const Icon = meta.icon;
  return (
    <span
      title={meta.tooltip}
      className={[
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
        meta.className,
      ].join(" ")}
    >
      <Icon className="h-2.5 w-2.5" />
      {meta.label}
    </span>
  );
}

export function isProvenanceLevel(x: unknown): x is ProvenanceLevel {
  return x === 1 || x === 2 || x === 3 || x === 4 || x === 5;
}
