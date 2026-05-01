import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getPathPlan } from "@/lib/agents/path-planner-runner";
import { TodayHero } from "@/components/today/TodayHero";
import { ThreeReasonsRow } from "@/components/today/ThreeReasonsRow";
import { ResumeTutorCard } from "@/components/today/ResumeTutorCard";
import { MountainPreviewCard } from "@/components/today/MountainPreviewCard";
import { PlannerError } from "@/components/features/mastery-path/today/PlannerError";
import { NudgeBanner } from "@/components/features/mastery-path/nudges/NudgeBanner";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string }> };

/**
 * UX Wave 1 — Today (Tier 1).
 *
 * Renders the hero ("Your move ~Nmin / <Action title>"), the Tier 2 chip
 * row of three evidence reasons, the resume-your-tutor card (if recent
 * activity), and the micro-mountain preview. Atlas Pings nudge banner
 * still surfaces as a prefix when one is urgent.
 *
 * The Director's "why" is sourced from the planner's
 * `bestNextAction.why.evidence` — the same data feeds both the hero
 * subtitle and the Why-this sheet so streaming feels grounded in real
 * evidence rather than ambient marketing copy.
 */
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
  const action = plan.payload.bestNextAction;
  const startHref = action.kind === "review"
    ? `/student/courses/${enrollment.courseId}/mastery-path/path`
    : `/student/courses/${enrollment.courseId}/mastery-path/path`;
  const pathHref = `/student/courses/${enrollment.courseId}/mastery-path/path`;

  return (
    <div className="space-y-6">
      {/* Phase 6 — Atlas Pings urgent nudge. Renders only when one exists. */}
      <NudgeBanner courseId={enrollment.courseId} />

      <TodayHero
        studentName={studentName}
        courseName={enrollment.course.title}
        projectedLabel={plan.payload.projectedGrade.label}
        projectedScore={plan.payload.projectedGrade.score}
        actionTitle={action.title}
        whySummary={action.why.summary}
        minutes={action.estimatedMinutes}
        startHref={startHref}
        planSource={plan.source}
        why={{
          summary: action.why.summary,
          evidence: action.why.evidence,
        }}
      />

      <ThreeReasonsRow evidence={action.why.evidence} />

      <ResumeTutorCard studentId={session.user.id} courseId={enrollment.courseId} />

      <MountainPreviewCard
        nodes={plan.payload.mountainNodes}
        pathHref={pathHref}
      />
    </div>
  );
}
