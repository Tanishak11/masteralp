import type { WeekOverview } from "@/lib/services/syllabus-week-overview";
import type { WeekStripItem } from "@/components/features/syllabus/week-progress-strip";
import { WeekHeroBanner } from "@/components/features/syllabus/week-hero-banner";
import { ThisWeekAgenda } from "@/components/features/syllabus/this-week-agenda";
import { WeekMasterySpotlight } from "@/components/features/syllabus/week-mastery-spotlight";

// ───────────────────────────────────────────────────────────────────────────
//  WeekFirstClassHome (server component, colocated private module)
//
//  The v2 student class home. Composes the three new surfaces:
//    1. WeekHeroBanner      — "Week 3 of 15" + progress strip + schedule link
//    2. ThisWeekAgenda      — lessons this week + due this week (2-col)
//    3. WeekMasterySpotlight — top 3 weak + emerging + "start session" CTA
//
//  Renders nothing "else" — the caller (page.tsx) still shows the pending
//  assessments hero, course leaderboard, and collapsed all-course progress
//  around this. Keeping this component narrow means the page stays in
//  charge of data fetching and layout ordering.
//
//  Underscore-prefixed filename = private module. Next.js App Router only
//  treats page.tsx / layout.tsx / etc. as routes; this is just a helper
//  colocated with the route that owns it.
// ───────────────────────────────────────────────────────────────────────────

export interface WeekFirstClassHomeProps {
  courseId: string;
  overview: WeekOverview;
}

/**
 * Build the week-state array for the top strip: past / current / future /
 * break dots. Caller already has total weeks + current weekNumber from the
 * overview; we don't re-query for just this.
 *
 * Break weeks without explicit metadata here are approximated as "future"
 * or "past" based on position. That's a minor fidelity loss — if we want
 * exact break rendering we'd need to pass the full week list in. For the
 * hero banner's compact 15-dot glance, this is fine.
 */
function buildWeekStrip(
  totalWeeks: number,
  currentWeekNumber: number,
  isCurrentBreak: boolean
): WeekStripItem[] {
  return Array.from({ length: totalWeeks }, (_, i) => {
    const n = i + 1;
    if (n === currentWeekNumber) {
      return { weekNumber: n, state: isCurrentBreak ? "break" : "current" };
    }
    return {
      weekNumber: n,
      state: n < currentWeekNumber ? "past" : "future",
    };
  });
}

export function WeekFirstClassHome({
  courseId,
  overview,
}: WeekFirstClassHomeProps) {
  const weekStrip = buildWeekStrip(
    overview.totalWeeks,
    overview.week.weekNumber,
    overview.week.isBreak
  );

  // On a break week there's nothing "this week" to agenda, and mastery
  // spotlight morphs to "catch up on prior weeks". For Phase 1 we show the
  // existing sections but with empty-state copy — Phase 2's mastery path
  // revamp will make the catch-up story louder.
  return (
    <div className="space-y-5">
      <WeekHeroBanner
        weekNumber={overview.week.weekNumber}
        totalWeeks={overview.totalWeeks}
        weekTitle={overview.week.title}
        weekTheme={overview.week.theme}
        daysIntoWeek={overview.daysIntoWeek}
        isBreak={overview.week.isBreak}
        courseId={courseId}
        weekStrip={weekStrip}
      />

      <ThisWeekAgenda
        courseId={courseId}
        lessons={overview.lessons}
        deliverables={overview.deliverables}
      />

      <WeekMasterySpotlight
        courseId={courseId}
        weekNumber={overview.week.weekNumber}
        weekTitle={overview.week.title}
        mastery={overview.studentMastery}
        allCaughtUp={overview.week.isBreak}
      />
    </div>
  );
}
