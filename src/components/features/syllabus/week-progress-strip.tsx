import { cn } from "@/lib/utils";

// ───────────────────────────────────────────────────────────────────────────
//  WeekProgressStrip
//
//  Horizontal row of dots, one per week. Visualises where the student /
//  professor is in the term at a glance.
//
//  Used by:
//    - Student WeekHeroBanner (compact variant, read-only)
//    - Professor SyllabusTimeline (Phase 3, clickable navigation)
//
//  No client-side state; pure server component. Wrap in a client component
//  with an onClick handler if you need navigation.
// ───────────────────────────────────────────────────────────────────────────

export type WeekState = "past" | "current" | "future" | "break";

export interface WeekStripItem {
  weekNumber: number;
  state: WeekState;
  /** Optional short label shown on hover/tap. */
  title?: string | null;
}

export interface WeekProgressStripProps {
  weeks: WeekStripItem[];
  /** When set, renders as clickable buttons; parent handles navigation. */
  onWeekClick?: (weekNumber: number) => void;
  /** Compact mode: smaller dots, tighter spacing. Used in the hero banner. */
  compact?: boolean;
  /** Show week numbers under each dot. Default: false. */
  showNumbers?: boolean;
  className?: string;
}

/**
 * State → visual tokens. Centralised so WeekHeroBanner and
 * ProfSyllabusTimeline never drift apart. The CSS uses design-system color
 * variables (primary, muted, border) — never hard-coded colours, so dark
 * mode and theme swaps keep working.
 */
const STATE_CLASSES: Record<WeekState, string> = {
  past: "bg-primary/60 border-primary/60",
  current: "bg-primary border-primary ring-2 ring-primary/30 ring-offset-2 ring-offset-background",
  future: "bg-transparent border-muted-foreground/30",
  break: "bg-transparent border-dashed border-muted-foreground/50",
};

export function WeekProgressStrip({
  weeks,
  onWeekClick,
  compact = false,
  showNumbers = false,
  className,
}: WeekProgressStripProps) {
  const dotSize = compact ? "h-2 w-2" : "h-3 w-3";
  const gapClass = compact ? "gap-1" : "gap-1.5";

  return (
    <div
      role="list"
      aria-label="Term progress by week"
      className={cn("flex items-center overflow-x-auto", gapClass, className)}
    >
      {weeks.map((w) => {
        const dot = (
          <span
            aria-label={`Week ${w.weekNumber}${w.title ? `: ${w.title}` : ""} (${w.state})`}
            className={cn(
              "block rounded-full border-2 transition-all shrink-0",
              dotSize,
              STATE_CLASSES[w.state]
            )}
          />
        );
        return (
          <div
            key={w.weekNumber}
            role="listitem"
            className="flex flex-col items-center gap-0.5 shrink-0"
          >
            {onWeekClick ? (
              <button
                type="button"
                onClick={() => onWeekClick(w.weekNumber)}
                className="p-0.5 -m-0.5 rounded cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/50"
                title={w.title ?? `Week ${w.weekNumber}`}
              >
                {dot}
              </button>
            ) : (
              <span title={w.title ?? `Week ${w.weekNumber}`} className="p-0.5 -m-0.5">
                {dot}
              </span>
            )}
            {showNumbers && (
              <span className="text-[10px] font-medium tabular-nums text-muted-foreground/60">
                {w.weekNumber}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
