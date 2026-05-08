import { YesterdayCard } from "@/components/today/YesterdayCard";
import { ExamRunwayCard } from "@/components/today/ExamRunwayCard";
import { StressfulWeekCard } from "@/components/today/StressfulWeekCard";
import { PreLectureBanner } from "@/components/today/PreLectureBanner";
import { AbandonedSessionCard } from "@/components/today/AbandonedSessionCard";

/**
 * CourseTodayPage — course-scoped variant of `/student/today`.
 *
 * Rendered by `/student/courses/[courseId]/mastery-path/today`. The
 * Path tab is now the "what to do right now" cockpit (anchor + 3-stage
 * ritual + horizon strip), so Today is reduced to the surfaces that
 * are *not* about the next action:
 *
 *   - AbandonedSessionCard — resume a paused session
 *   - StressfulWeekCard    — meta alert when the workload is dense
 *   - PreLectureBanner     — banner if a lecture is within 2 hours
 *   - YesterdayCard        — yesterday's recap + mastery deltas
 *   - ExamRunwayCard       — focused exam-prep countdown
 *
 * Removed (now lived by Path):
 *   - TodayActionCard      — Path's hero owns the next-action surface
 *   - HorizonCard          — Path's HorizonStrip shows the week ahead
 *
 * Cards intentionally omitted vs the standalone Today:
 *   - ReengagementBanner / EmotionalStateBanner — user-level signals;
 *     they live on the global `/student/today` page.
 */
export function CourseTodayPage({ courseId }: { courseId: string }) {
  const today = new Date();
  const dateLine = today.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-8">
        <p className="text-sm font-semibold tracking-tight text-ink">
          {dateLine}
        </p>
      </header>

      <AbandonedSessionCard courseId={courseId} />
      <StressfulWeekCard courseId={courseId} />
      <PreLectureBanner courseId={courseId} />

      <div className="space-y-6">
        <YesterdayCard courseId={courseId} />
        <ExamRunwayCard courseId={courseId} />
      </div>
    </main>
  );
}
