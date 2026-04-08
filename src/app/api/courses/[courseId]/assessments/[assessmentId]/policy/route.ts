import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId, assessmentId } = await params;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
  });
  if (!course) {
    return apiError("Course not found", 404);
  }

  const assessment = await db.assessment.findFirst({
    where: { id: assessmentId, courseId },
  });
  if (!assessment) {
    return apiError("Assessment not found", 404);
  }

  const body = await req.json();

  const {
    retakesEnabled,
    retakeLimit,
    retakeWindowDays,
    remediationRequired,
    pointsRecoveryEnabled,
    recoveryModel,
    recoveryCap,
    retakeEligibilityThreshold,
    aiQuestionGenEnabled,
    professorApprovalRequired,
    questionSourceMode,
    sameObjectiveRequired,
    sameDifficultyRequired,
    reviewOnly,
  } = body;

  try {
    const policy = await db.assessmentPolicy.upsert({
      where: { assessmentId },
      update: {
        retakesEnabled,
        retakeLimit,
        retakeWindowDays,
        remediationRequired,
        pointsRecoveryEnabled,
        recoveryModel,
        recoveryCap,
        retakeEligibilityThreshold,
        aiQuestionGenEnabled,
        professorApprovalRequired,
        questionSourceMode,
        sameObjectiveRequired,
        sameDifficultyRequired,
        reviewOnly,
      },
      create: {
        assessmentId,
        retakesEnabled,
        retakeLimit,
        retakeWindowDays,
        remediationRequired,
        pointsRecoveryEnabled,
        recoveryModel,
        recoveryCap,
        retakeEligibilityThreshold,
        aiQuestionGenEnabled,
        professorApprovalRequired,
        questionSourceMode,
        sameObjectiveRequired,
        sameDifficultyRequired,
        reviewOnly,
      },
    });

    return NextResponse.json({ policy });
  } catch (err) {
    logger.error("Failed to update policy", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "Failed to update policy" }, { status: 500 });
  }
}
