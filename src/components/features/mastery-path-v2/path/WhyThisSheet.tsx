"use client";

import {
  BookOpen,
  Brain,
  CalendarDays,
  Gauge,
  ScrollText,
} from "lucide-react";
import type * as React from "react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { PathPlannerOutput } from "@/lib/agents/definitions/path-planner";

type Evidence = PathPlannerOutput["bestNextAction"]["why"]["evidence"];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /// Friendly headline shown at the top of the sheet — usually the action title.
  title: string;
  /// Plain-language summary the agent emitted alongside the structured evidence.
  summary: string;
  evidence: Evidence;
}

const ROW_DEFS: Array<{
  key: keyof Omit<Evidence, "confidencePct">;
  label: string;
  source: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}> = [
  {
    key: "fromAssessment",
    label: "From your last quiz",
    source: "get_mastery_snapshot",
    icon: Gauge,
    tone: "text-sky-300",
  },
  {
    key: "fromMaterial",
    label: "From your course materials",
    source: "retrieve_material",
    icon: BookOpen,
    tone: "text-amber-300",
  },
  {
    key: "fromMastery",
    label: "From your mastery trend",
    source: "get_mastery_snapshot",
    icon: Gauge,
    tone: "text-emerald-300",
  },
  {
    key: "fromDeadline",
    label: "From your syllabus",
    source: "get_today_mission",
    icon: CalendarDays,
    tone: "text-rose-300",
  },
  {
    key: "fromMemory",
    label: "From what I remember about you",
    source: "memory_read",
    icon: Brain,
    tone: "text-fuchsia-300",
  },
];

/**
 * Right-side drawer that explains *why* a recommendation was made. Each row
 * cites one of the agent's structured evidence fields plus the underlying tool
 * source — so the student can see "From your last quiz" rather than the raw
 * tool name. Rows with null evidence are hidden (no fillers).
 *
 * Used by both BestNextActionCard ("Why this concept?") and TopicCardPopover
 * ("Explain Why").
 */
export function WhyThisSheet({
  open,
  onOpenChange,
  title,
  summary,
  evidence,
}: Props) {
  const populated = ROW_DEFS.filter((r) => evidence[r.key] != null && evidence[r.key] !== "");
  const confidence = Math.round(evidence.confidencePct);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-[min(92vw,400px)] sm:max-w-[400px] overflow-y-auto"
      >
        <SheetHeader>
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            <ScrollText className="h-3 w-3" />
            <span>Why this</span>
          </div>
          <SheetTitle className="leading-tight">{title}</SheetTitle>
          <SheetDescription>{summary}</SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-3 px-4 pb-4">
          {populated.length === 0 ? (
            <p className="rounded-lg bg-foreground/5 p-3 text-[12px] text-muted-foreground">
              The agent didn&apos;t cite specific evidence for this recommendation.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {populated.map((r) => {
                const Icon = r.icon;
                return (
                  <li
                    key={r.key}
                    className="flex gap-3 rounded-lg bg-foreground/5 p-3"
                  >
                    <div className={cn("mt-0.5 flex-shrink-0", r.tone)}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                        {r.label}
                      </div>
                      <p className="mt-0.5 text-[13px] leading-snug text-foreground/90">
                        {evidence[r.key]}
                      </p>
                      <div className="mt-1 text-[10px] text-muted-foreground/80">
                        Source: <code className="font-mono">{r.source}</code>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="rounded-lg bg-foreground/5 p-3">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              <span>Atlas&apos;s confidence</span>
              <span className="tabular-nums text-foreground/80">{confidence}%</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  confidence >= 75
                    ? "bg-emerald-400"
                    : confidence >= 50
                      ? "bg-amber-300"
                      : "bg-rose-300",
                )}
                style={{ width: `${Math.max(2, confidence)}%` }}
              />
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
