import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getPathPlan } from "@/lib/agents/path-planner-runner";
import { TodayHero } from "@/components/features/mastery-path-v2/today/TodayHero";
import { BestNextAction } from "@/components/features/mastery-path-v2/today/BestNextAction";
import { PlannerError } from "@/components/features/mastery-path-v2/today/PlannerError";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const enrollment = await db.enrollment.findFirst({
    where: { studentId: session.user.id },
    orderBy: { enrolledAt: "desc" },
    select: {
      courseId: true,
      course: { select: { title: true, universityId: true } },
    },
  });

  if (!enrollment) {
    return (
      <div className="rounded-lg border p-6 text-sm text-muted-foreground">
        You aren&apos;t enrolled in any courses yet.
      </div>
    );
  }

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
      <BestNextAction action={plan.payload.bestNextAction} />
    </div>
  );
}
