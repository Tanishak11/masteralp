"use client";

import { Sparkles, BookOpen, Target, Calendar, Brain, Library } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { StreamingText } from "@/components/streaming/StreamingText";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

/**
 * UX Wave 1 — "Why this?" sheet.
 *
 * Surfaces the planner's reasoning in two layers:
 *   1. The headline `summary` streams in token-by-token (uses
 *      <StreamingText>) for the "Atlas is thinking out loud" feel.
 *   2. Up to 5 evidence chips with the planner's per-source citations
 *      (assessment / material / mastery / deadline / memory).
 *
 * No backend call — the data has already been fetched server-side as part
 * of the Today page render. The streaming is a UX flourish on local data.
 */

export type WhyThisData = {
  summary: string;
  evidence: {
    fromAssessment: string | null;
    fromMaterial: string | null;
    fromMastery: string | null;
    fromDeadline: string | null;
    fromMemory: string | null;
    confidencePct: number;
  };
};

type Props = {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  actionTitle: string;
  why: WhyThisData;
};

const ROWS: Array<{
  key: keyof WhyThisData["evidence"];
  label: string;
  icon: typeof BookOpen;
  tint: string;
}> = [
  { key: "fromMastery",    label: "Mastery signal",    icon: Target,   tint: "bg-progress-soft  text-progress-deep" },
  { key: "fromAssessment", label: "Assessment trace",  icon: Library,  tint: "bg-thinking-soft  text-thinking" },
  { key: "fromMaterial",   label: "Material match",    icon: BookOpen, tint: "bg-summit-soft    text-momentum-deep" },
  { key: "fromDeadline",   label: "Upcoming deadline", icon: Calendar, tint: "bg-momentum-soft  text-momentum-deep" },
  { key: "fromMemory",     label: "From your memory",  icon: Brain,    tint: "bg-accent         text-accent-foreground" },
];

export function WhyThisSheet({ open, onOpenChange, actionTitle, why }: Props) {
  const evidenceRows = ROWS.filter((r) => why.evidence[r.key]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg p-0 overflow-y-auto"
      >
        <SheetHeader className="border-b border-border p-6 pb-5 space-y-3 bg-surface-warm">
          <div className="flex items-start gap-3">
            <AtlasMascot pose="thinking" size={56} animate />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                Why this?
              </p>
              <SheetTitle className="text-lg leading-tight font-bold tracking-tight">
                {actionTitle}
              </SheetTitle>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "shrink-0 rounded-pill text-[10px] font-bold uppercase tracking-wider",
                why.evidence.confidencePct >= 75
                  ? "border-progress/40 text-progress-deep bg-progress-soft"
                  : why.evidence.confidencePct >= 50
                    ? "border-momentum/40 text-momentum-deep bg-momentum-soft"
                    : "border-border text-ink-muted",
              )}
              title={`Atlas's confidence in this recommendation`}
            >
              {Math.round(why.evidence.confidencePct)}% confidence
            </Badge>
          </div>
        </SheetHeader>

        <div className="p-6 space-y-6">
          <div className="rounded-card border border-border bg-card p-5 shadow-depth-1">
            <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted mb-2 flex items-center gap-1.5">
              <Sparkles className="h-3 w-3 text-thinking" />
              Atlas's reasoning
            </p>
            <StreamingText
              text={why.summary}
              cps={28}
              className="text-base leading-relaxed text-ink-strong"
            />
          </div>

          {evidenceRows.length > 0 && (
            <div className="space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                Evidence ({evidenceRows.length})
              </p>
              <ul className="space-y-2">
                {evidenceRows.map((row) => {
                  const text = why.evidence[row.key];
                  if (!text) return null;
                  return (
                    <li
                      key={row.key}
                      className="rounded-tile border border-border bg-card p-4 transition-shadow hover:shadow-depth-2"
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-pill",
                            row.tint,
                          )}
                        >
                          <row.icon className="h-4 w-4" strokeWidth={1.8} />
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                            {row.label}
                          </p>
                          <p className="mt-1 text-sm leading-relaxed text-ink">{text}</p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <p className="text-xs text-ink-subtle leading-relaxed">
            Atlas's planner picks the single best next action from your
            mastery snapshot, the course materials, your past assessments,
            upcoming deadlines, and what it's already learned about how you
            study. You can always{" "}
            <span className="font-semibold text-ink-muted">Skip</span> to
            see alternatives.
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
