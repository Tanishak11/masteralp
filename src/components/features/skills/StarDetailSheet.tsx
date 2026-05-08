"use client";

import { Sparkles, Calendar } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";

export type StarPayload = {
  id: string;
  name: string;
  pKnown: number;
  recencyDays: number;
  domain: string | null;
  evidence: Array<{
    conceptId: string;
    conceptName: string;
    courseCode: string | null;
    courseTitle: string | null;
    pKnown: number;
    weight: number;
  }>;
};

type Props = {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  star: StarPayload | null;
};

/**
 * UX Wave 3 — drill into one universal-skill star.
 *
 * Surfaces the per-course evidence that contributed to this universal
 * concept's pKnown — making "skills constellation" something the
 * student can actually audit instead of a pretty backdrop.
 */
export function StarDetailSheet({ open, onOpenChange, star }: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md p-0 overflow-y-auto">
        {star && (
          <>
            <SheetHeader className="border-b border-border p-6 pb-5 space-y-3 bg-surface-warm">
              <div className="flex items-start gap-3">
                <AtlasMascot pose="encouraging" size={48} animate />
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                    Universal concept · {star.domain ?? "general"}
                  </p>
                  <SheetTitle className="text-base leading-snug font-bold tracking-tight">
                    {star.name}
                  </SheetTitle>
                </div>
              </div>
              <div className="flex items-center gap-3 text-[12px]">
                <Badge
                  variant="outline"
                  className={cn(
                    "rounded-pill text-[10px] font-bold uppercase tracking-widest",
                    star.pKnown >= 0.85
                      ? "bg-progress-soft text-progress-deep border-progress/30"
                      : star.pKnown >= 0.6
                        ? "bg-summit-soft text-momentum-deep border-summit/30"
                        : "bg-momentum-soft text-momentum-deep border-momentum/30",
                  )}
                >
                  pKnown {(star.pKnown * 100).toFixed(0)}%
                </Badge>
                <span className="inline-flex items-center gap-1 text-ink-muted">
                  <Calendar className="h-3 w-3" />
                  {star.recencyDays === 0
                    ? "Today"
                    : `${star.recencyDays}d ago`}
                </span>
              </div>
            </SheetHeader>

            <div className="p-6 space-y-4">
              <p className="text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                Course evidence ({star.evidence.length})
              </p>
              {star.evidence.length === 0 ? (
                <p className="text-sm text-ink-muted">
                  No per-course evidence yet — Atlas will start filling this
                  in as you cover related material.
                </p>
              ) : (
                <ul className="space-y-2">
                  {star.evidence
                    .slice()
                    .sort((a, b) => b.weight - a.weight)
                    .slice(0, 8)
                    .map((e) => (
                      <li
                        key={e.conceptId}
                        className="rounded-tile border border-border bg-card p-3 space-y-1"
                      >
                        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-ink-muted">
                          {e.courseCode ? (
                            <Badge
                              variant="outline"
                              className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-thinking/30 bg-thinking-soft text-thinking"
                            >
                              {e.courseCode}
                            </Badge>
                          ) : null}
                          {e.courseTitle && (
                            <span className="text-ink-subtle font-mono normal-case">
                              {e.courseTitle}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-medium text-ink-strong">{e.conceptName}</p>
                        <div className="flex items-center gap-3 text-[11px] text-ink-muted font-mono">
                          <span>pKnown {(e.pKnown * 100).toFixed(0)}%</span>
                          <span>weight {e.weight.toFixed(2)}</span>
                        </div>
                      </li>
                    ))}
                </ul>
              )}

              <p className="text-[11px] text-ink-subtle leading-relaxed pt-2 border-t border-border flex items-start gap-2">
                <Sparkles className="h-3 w-3 mt-0.5 shrink-0" />
                Universal pKnown is a weighted rollup of every per-course
                concept that maps to this star. New courses inherit a
                head-start when you enroll.
              </p>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
