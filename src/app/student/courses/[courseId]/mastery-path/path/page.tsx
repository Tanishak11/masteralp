import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getPathPlan } from "@/lib/agents/path-planner-runner";
import { readCachedStrategicPlan } from "@/lib/services/strategic-plan";
import { JourneyPathClient } from "@/components/features/mastery-path/path/JourneyPathClient";
import { PlannerError } from "@/components/features/mastery-path/today/PlannerError";
import { WeekStrip } from "@/components/features/mastery-path/path/WeekStrip";
import { ExamRunway } from "@/components/features/mastery-path/path/ExamRunway";
import { buildJourneyViewModel } from "@/lib/services/path-view-model";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

export default async function PathPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: {
      courseId: true,
      course: { select: { title: true, universityId: true } },
    },
  });
  if (!enrollment) notFound();

  let plan;
  try {
    plan = await getPathPlan({
      studentId: session.user.id,
      courseId: enrollment.courseId,
      universityId: enrollment.course.universityId,
    });
  } catch (err) {
    logger.error("Path page: planner failed", {
      userId: session.user.id,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return <PlannerError courseName={enrollment.course.title} />;
  }

  const vm = await buildJourneyViewModel({
    studentId: session.user.id,
    courseId: enrollment.courseId,
    planPayload: plan.payload,
  });

  // Phase 5 — long-horizon Strategist surfaces. Read-only here: we
  // don't trigger a refresh on render (the nightly cron + first POST
  // own that). Null-safe — empty state renders a tasteful blank.
  const strategic = await readCachedStrategicPlan({
    studentId: session.user.id,
    courseId: enrollment.courseId,
  });

  return (
    <div className="flex flex-col gap-4">
      {strategic && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <WeekStrip
              plan={strategic.payload}
              weekStart={strategic.weekStart}
              source={strategic.source}
            />
          </div>
          <div className="lg:col-span-1">
            <ExamRunway plan={strategic.payload} />
          </div>
        </div>
      )}
      <JourneyPathClient
        vm={vm}
        courseId={enrollment.courseId}
        source={plan.source}
        trace={plan.trace ?? null}
        role={session.user.role}
      />
    </div>
  );
}
