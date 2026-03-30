import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const session = await auth();
  if (!session?.user || (session.user as Record<string, unknown>).role !== "PROFESSOR") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { assessmentId } = await params;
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
    console.error("Failed to update policy:", err);
    return NextResponse.json({ error: "Failed to update policy" }, { status: 500 });
  }
}
