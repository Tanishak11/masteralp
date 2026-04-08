import { db } from "@/lib/db";
import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, tooManyRequests } from "@/lib/api-utils";
import { rateLimit } from "@/lib/rate-limit";
import { logger } from "@/lib/logger";

/**
 * GDPR Art. 17 — Right to erasure.
 * Permanently deletes the user account and all associated data.
 * Professors cannot delete their account if they have active courses with enrolled students.
 */
export async function DELETE() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const rl = rateLimit(`delete-account:${userId}`, 2, 60_000 * 60);
  if (!rl.success) return tooManyRequests();

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, email: true },
  });
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

  // Professors with active courses containing students cannot self-delete
  if (user.role === "PROFESSOR") {
    const activeCourseWithStudents = await db.course.findFirst({
      where: {
        professorId: userId,
        isActive: true,
        enrollments: { some: {} },
      },
    });
    if (activeCourseWithStudents) {
      return NextResponse.json(
        { error: "Cannot delete account while you have active courses with enrolled students. Archive or transfer your courses first." },
        { status: 409 },
      );
    }
  }

  logger.info("Account deletion requested", { userId, role: user.role, email: user.email });

  // Cascade delete in order of dependency
  await db.$transaction(async (tx) => {
    // Assessment responses and attempts
    await tx.attemptResponse.deleteMany({ where: { attempt: { studentId: userId } } });
    await tx.gradeRecoveryRecord.deleteMany({ where: { attempt: { studentId: userId } } });
    await tx.retakeVersion.deleteMany({ where: { sourceAttempt: { studentId: userId } } });
    await tx.remediationPlan.deleteMany({ where: { studentId: userId } });
    await tx.diagnosticProfile.deleteMany({ where: { studentId: userId } });
    await tx.assessmentAttempt.deleteMany({ where: { studentId: userId } });

    // Mastery data
    await tx.conceptMastery.deleteMany({ where: { studentId: userId } });
    await tx.topicMastery.deleteMany({ where: { studentId: userId } });
    await tx.studentStreak.deleteMany({ where: { studentId: userId } });

    // Study plans (cascading through missions → items)
    const plans = await tx.studyPlan.findMany({ where: { studentId: userId }, select: { id: true } });
    const planIds = plans.map((p) => p.id);
    if (planIds.length > 0) {
      await tx.studyMissionItem.deleteMany({ where: { mission: { planId: { in: planIds } } } });
      await tx.studyMission.deleteMany({ where: { planId: { in: planIds } } });
      await tx.studyPlan.deleteMany({ where: { id: { in: planIds } } });
    }

    // Gamification
    await tx.studentBadge.deleteMany({ where: { studentId: userId } });
    await tx.xpEvent.deleteMany({ where: { studentId: userId } });
    await tx.studentXp.deleteMany({ where: { studentId: userId } });
    await tx.practiceResponse.deleteMany({ where: { studentId: userId } });
    await tx.calibrationScore.deleteMany({ where: { studentId: userId } });
    await tx.topicReadiness.deleteMany({ where: { studentId: userId } });
    await tx.overallReadiness.deleteMany({ where: { studentId: userId } });
    await tx.gamificationStreak.deleteMany({ where: { studentId: userId } });
    await tx.questProgress.deleteMany({ where: { studentId: userId } });
    await tx.bossRoundAttempt.deleteMany({ where: { studentId: userId } });
    await tx.microLessonView.deleteMany({ where: { studentId: userId } });

    // Interventions (as student recipient)
    await tx.intervention.deleteMany({ where: { studentId: userId } });

    // Enrollments
    await tx.enrollment.deleteMany({ where: { studentId: userId } });

    // Learning events (anonymize instead of delete for aggregate analytics)
    await tx.learningEvent.updateMany({
      where: { userId },
      data: { userId: "deleted", payload: {} },
    });

    // Professor-specific: delete owned courses if no students (guard already checked above)
    if (user.role === "PROFESSOR") {
      const ownedCourses = await tx.course.findMany({ where: { professorId: userId }, select: { id: true } });
      const courseIds = ownedCourses.map((c) => c.id);
      if (courseIds.length > 0) {
        // Remove interventions created by this professor
        await tx.intervention.deleteMany({ where: { teacherId: userId } });
        // Course content
        await tx.attemptResponse.deleteMany({ where: { attempt: { assessment: { courseId: { in: courseIds } } } } });
        await tx.assessmentAttempt.deleteMany({ where: { assessment: { courseId: { in: courseIds } } } });
        await tx.question.deleteMany({ where: { assessment: { courseId: { in: courseIds } } } });
        await tx.assessmentPolicy.deleteMany({ where: { assessment: { courseId: { in: courseIds } } } });
        await tx.assessment.deleteMany({ where: { courseId: { in: courseIds } } });
        await tx.course.deleteMany({ where: { id: { in: courseIds } } });
      }
      // Materials
      await tx.material.deleteMany({ where: { userId } });
    }

    // Finally, delete the user
    await tx.user.delete({ where: { id: userId } });
  });

  logger.info("Account deleted successfully", { userId });

  return NextResponse.json({ deleted: true });
}
