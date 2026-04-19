"use client";

import { cn } from "@/lib/utils";
import type { WeekRibbonItem } from "@/lib/services/syllabus-weekly-study-plan";

// ───────────────────────────────────────────────────────────────────────────
//  MasteryPathWeekRibbon
//
//  Horizontal progress strip at the top of the Mastery Path when the syllabus
//  is active. One node per week: past=muted check, current=pulsing primary,
//  future=outlined, break=dashed. Click scrolls to the matching section
//  (implemented by parent via onWeekClick).
//
//  Mobile: horizontal scroll with scroll-snap; desktop: fits on one row.
// ───────────────────────────────────────────────────────────────────────────

export interface MasteryPathWeekRibbonProps {
  weeks: WeekRibbonItem[];
  currentWeekNumber: number;
  /** Optional click handler — parent chooses how to react (scroll, router nav). */
  onWeekClick?: (weekNumber: number) => void;
  className?: string;
}

export function MasteryPathWeekRibbon({
  weeks,
  currentWeekNumber,
  onWeekClick,
  className,
}: MasteryPathWeekRibbonProps) {
  return (
    <nav
      aria-label="Term progress by week"
      className={cn(
        "flex items-center gap-1.5 overflow-x-auto rounded-lg border bg-muted/30 px-3 py-2 scroll-smooth",
        "snap-x snap-mandatory md:snap-none",
        className
      )}
    >
      <span className="shrink-0 pr-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground/70">
        Term
      </span>
      {weeks.map((w) => {
        const isCurrent = w.state === "current";
        return (
          <button
            key={w.weekNumber}
            type="button"
            onClick={onWeekClick ? () => onWeekClick(w.weekNumber) : undefined}
            className={cn(
              "group relative shrink-0 snap-center rounded-full border-2 px-2.5 py-1 text-[11px] font-semibold tabular-nums transition-all",
              w.state === "past" &&
                "border-primary/50 bg-primary/15 text-primary hover:bg-primary/25",
              isCurrent &&
                "border-primary bg-primary text-primary-foreground ring-2 ring-primary/30 ring-offset-2 ring-offset-background animate-pulse",
              w.state === "future" &&
                "border-muted-foreground/30 bg-background text-muted-foreground hover:border-muted-foreground/50",
              w.state === "break" &&
                "border-dashed border-muted-foreground/40 bg-background text-muted-foreground/60",
              !onWeekClick && "cursor-default"
            )}
            title={
              w.title
                ? `Week ${w.weekNumber} — ${w.title}`
                : `Week ${w.weekNumber}${isCurrent ? " (current)" : ""}`
            }
            aria-current={isCurrent ? "step" : undefined}
            disabled={!onWeekClick}
          >
            {w.weekNumber}
            {isCurrent && (
              <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary" />
              </span>
            )}
          </button>
        );
      })}
      <span className="ml-auto shrink-0 pl-2 text-[10px] font-semibold text-muted-foreground">
        W{currentWeekNumber}/{weeks.length}
      </span>
    </nav>
  );
}
