import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { notFound, redirect } from "next/navigation";

// ───────────────────────────────────────────────────────────────────────────
//  This page used to render its own per-attempt remediation view, pulling
//  from RemediationPlan + DiagnosticProfile. That was the second of the
//  TWO PARALLEL "what to study after an assessment" pipelines that caused
//  the mismatch the user reported: the per-attempt page and the dedicated
//  /student/study-plan tab showed completely different content.
//
//  Now this route is a thin server redirect to the unified study plan
//  view. The student is sent to:
//
//    /student/study-plan?course=<courseId>&fromAttempt=<attemptId>
//
//  The main study plan page reads `fromAttempt` and surfaces an
//  attempt-context banner ("From your <Assessment X> attempt — 67%")
//  while rendering the SAME StudyMission rows that powered the per-
//  attempt remediation page used to show. One source of truth, one UI.
//
//  The route is preserved for backwards compatibility with old links,
//  bookmarks, and any in-app navigation that still points here.
// ───────────────────────────────────────────────────────────────────────────

export default async function StudentStudyPlanDetailPage({
  params,
}: {
  params: Promise<{ assessmentId: string; attemptId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { assessmentId, attemptId } = await params;

  // Verify ownership AND fetch the courseId we need for the redirect
  // target. We deliberately do the minimum query here — the unified page
  // re-fetches everything it needs from /api/student/study-plan/smart.
  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId, studentId: session.user.id },
    select: {
      assessmentId: true,
      assessment: { select: { courseId: true } },
    },
  });

  if (!attempt || attempt.assessmentId !== assessmentId) {
    notFound();
  }

  const courseId = attempt.assessment.courseId;
  if (!courseId) {
    redirect("/student/study-plan");
  }

  redirect(
    `/student/study-plan?course=${courseId}&fromAttempt=${attemptId}`
  );
}
