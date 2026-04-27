import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getPathPlan } from "@/lib/agents/path-planner-runner";
import { MountainPath } from "@/components/features/mastery-path-v2/path/MountainPath";
import { PathLegend } from "@/components/features/mastery-path-v2/path/PathLegend";
import { PlannerError } from "@/components/features/mastery-path-v2/today/PlannerError";

export const dynamic = "force-dynamic";

export default async function PathPage() {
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
    logger.error("Path page: planner failed", {
      userId: session.user.id,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return <PlannerError courseName={enrollment.course.title} />;
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-card p-2 shadow-sm">
        <MountainPath
          nodes={plan.payload.mountainNodes}
          edges={plan.payload.edges}
          projectedGrade={plan.payload.projectedGrade}
        />
      </div>
      <PathLegend />
    </div>
  );
}
