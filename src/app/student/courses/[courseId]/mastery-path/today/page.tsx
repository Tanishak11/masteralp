import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getPathPlan } from "@/lib/agents/path-planner-runner";
import { TodayHero } from "@/components/features/mastery-path/today/TodayHero";
import { BestNextAction } from "@/components/features/mastery-path/today/BestNextAction";
import { PlannerError } from "@/components/features/mastery-path/today/PlannerError";
import { ResumeTutorCard } from "@/components/features/mastery-path/today/ResumeTutorCard";
import { NudgeBanner } from "@/components/features/mastery-path/nudges/NudgeBanner";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

export default async function TodayPage({ params }: Props) {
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
    logger.error("Today page: planner failed", {
      userId: session.user.id,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return <PlannerError courseName={enrollment.course.title} />;
  }

  const studentName = session.user.name?.split(" ")[0];

  return (
    <div className="space-y-6">
      <TodayHero
        studentName={studentName}
        courseName={enrollment.course.title}
        projectedGrade={plan.payload.projectedGrade}
        generatedAt={plan.generatedAt}
        source={plan.source}
      />
      {/* Phase 6 — Atlas Pings. Renders only when an urgent nudge exists. */}
      <NudgeBanner courseId={enrollment.courseId} />
      <BestNextAction action={plan.payload.bestNextAction} courseId={enrollment.courseId} />
      <ResumeTutorCard studentId={session.user.id} courseId={enrollment.courseId} />
    </div>
  );
}
