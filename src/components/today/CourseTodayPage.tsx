import { YesterdayCard } from "@/components/today/YesterdayCard";
import { TodayActionCard } from "@/components/today/TodayActionCard";
import { HorizonCard } from "@/components/today/HorizonCard";
import { ExamRunwayCard } from "@/components/today/ExamRunwayCard";
import { StressfulWeekCard } from "@/components/today/StressfulWeekCard";
import { PreLectureBanner } from "@/components/today/PreLectureBanner";
import { AbandonedSessionCard } from "@/components/today/AbandonedSessionCard";

/**
 * CourseTodayPage — course-scoped variant of `/student/today`.
 *
 * Rendered by `/student/courses/[courseId]/mastery-path/today`. Same
 * layout as the standalone Today, but every card that fans out across
 * enrolled courses (StressfulWeek, Horizon, ExamRunway, TodayAction,
 * Yesterday) is passed the `courseId` so it filters to a single
 * course on the API side. Without this, opening BUS 284's Today tab
 * would surface BUS 290's deadlines / sessions / runways.
 *
 * Cards intentionally omitted vs the standalone Today:
 *   - ReengagementBanner — re-engagement is a user-level signal
 *   - EmotionalStateBanner — same
 * Those live on the global `/student/today` page; the course-scoped
 * tab stays focused on this course.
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

      <AbandonedSessionCard />
      <StressfulWeekCard courseId={courseId} />
      <PreLectureBanner />

      <div className="space-y-6">
        <YesterdayCard courseId={courseId} />
        <TodayActionCard courseId={courseId} />
        <ExamRunwayCard courseId={courseId} />
        <HorizonCard courseId={courseId} />
      </div>
    </main>
  );
}
