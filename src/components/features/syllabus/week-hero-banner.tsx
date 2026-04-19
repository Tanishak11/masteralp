import Link from "next/link";
import { ArrowRight, CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { WeekProgressStrip, type WeekStripItem } from "./week-progress-strip";

// ───────────────────────────────────────────────────────────────────────────
//  WeekHeroBanner
//
//  The top "Week 3 of 15 — Memory hierarchy & caches" ribbon on the student
//  week-first class home and professor syllabus-as-home. Left: title + theme.
//  Middle: compact WeekProgressStrip. Right: "Full schedule →" link to the
//  course calendar.
//
//  Mobile: stacks to two lines; progress strip collapses to "Week N / M" pill.
// ───────────────────────────────────────────────────────────────────────────

export interface WeekHeroBannerProps {
  weekNumber: number;
  totalWeeks: number;
  weekTitle: string | null;
  weekTheme: string | null;
  daysIntoWeek: number;
  isBreak: boolean;
  courseId: string;
  /** When provided, renders the strip with actual dots; otherwise
   *  falls back to compact "W3 / 15" text. The strip needs the full array
   *  of week states — compute this server-side from the syllabus shape. */
  weekStrip?: WeekStripItem[];
  className?: string;
}

const DAY_LABELS = [
  "Monday of week",
  "Tuesday of week",
  "Wednesday of week",
  "Thursday of week",
  "Friday of week",
  "Saturday of week",
  "Sunday of week",
];

export function WeekHeroBanner({
  weekNumber,
  totalWeeks,
  weekTitle,
  weekTheme,
  daysIntoWeek,
  isBreak,
  courseId,
  weekStrip,
  className,
}: WeekHeroBannerProps) {
  // daysIntoWeek is 0..6; daysLeft is 6-daysIntoWeek. We bias the phrasing
  // to "3 days left" rather than "3 days in" because students care about
  // time remaining, not time elapsed.
  const daysLeft = Math.max(0, 6 - daysIntoWeek);

  const heading = isBreak
    ? `Week ${weekNumber} · Break`
    : `Week ${weekNumber} of ${totalWeeks}`;

  const subheading = weekTitle ?? weekTheme ?? null;

  return (
    <section
      aria-label="Current week banner"
      className={cn(
        "rounded-xl border-2 border-primary/30 bg-gradient-to-br from-primary/[0.06] to-primary/[0.02] p-4 shadow-sm md:p-5",
        isBreak && "border-muted-foreground/30 from-muted/30 to-muted/5",
        className
      )}
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        {/* Left: title + optional subheading */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-bold tracking-tight md:text-xl">
              {heading}
            </h2>
            {isBreak && (
              <Badge variant="secondary" className="h-5 px-1.5 text-[10px] uppercase">
                Break
              </Badge>
            )}
          </div>
          {subheading && (
            <p className="mt-0.5 text-sm font-medium text-foreground/80 md:text-base">
              {subheading}
            </p>
          )}
          {!isBreak && (
            <p className="mt-1 text-xs text-muted-foreground">
              {DAY_LABELS[daysIntoWeek] ?? `Day ${daysIntoWeek + 1} of week`}
              {daysLeft > 0 && (
                <>
                  <span className="mx-1.5 text-muted-foreground/40">·</span>
                  <span>
                    {daysLeft} day{daysLeft !== 1 && "s"} left
                  </span>
                </>
              )}
            </p>
          )}
        </div>

        {/* Middle: strip (desktop) */}
        {weekStrip && weekStrip.length > 0 && (
          <div className="hidden min-w-0 flex-1 items-center justify-center md:flex">
            <WeekProgressStrip weeks={weekStrip} compact />
          </div>
        )}

        {/* Right: full-schedule link */}
        <div className="flex shrink-0 items-center justify-between gap-3 md:justify-end">
          {/* Mobile fallback pill when strip is hidden */}
          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-primary md:hidden">
            W{weekNumber} / {totalWeeks}
          </span>
          <Link
            href={`/student/courses/${courseId}/calendar`}
            className="inline-flex items-center gap-1 rounded-md text-xs font-medium text-primary hover:underline"
          >
            <CalendarDays className="h-3.5 w-3.5" />
            <span>Full schedule</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </section>
  );
}
