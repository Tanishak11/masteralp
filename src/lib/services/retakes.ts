import { db } from "@/lib/db";

export async function generateRetakeVersion(attemptId: string) {
  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      assessment: {
        include: {
          policy: true,
          course: true,
          questions: {
            include: {
              topics: true,
              concepts: true,
              objectives: true,
            },
          },
        },
      },
      diagnostic: true,
    },
  });

  if (!attempt || !attempt.assessment.policy) {
    throw new Error("Attempt or policy not found");
  }

  const policy = attempt.assessment.policy;
  if (!policy.retakesEnabled) throw new Error("Retakes are not enabled");

  const existingVersion = await db.retakeVersion.findUnique({
    where: { sourceAttemptId: attemptId },
  });
  if (existingVersion) {
    throw new Error("A retake has already been generated for this attempt");
  }

  // Check retake limit
  const existingRetakes = await db.assessmentAttempt.count({
    where: {
      assessmentId: attempt.assessmentId,
      studentId: attempt.studentId,
      attemptType: "RETAKE",
    },
  });
  if (existingRetakes >= policy.retakeLimit) throw new Error("Retake limit reached");

  // Check eligibility threshold
  if (policy.retakeEligibilityThreshold != null && attempt.percentage !== null) {
    if (attempt.percentage >= policy.retakeEligibilityThreshold) {
      throw new Error("Score above retake eligibility threshold");
    }
  }

  // Check remediation requirement
  if (policy.remediationRequired) {
    const remediation = await db.remediationPlan.findUnique({
      where: { attemptId },
    });
    if (!remediation || remediation.status !== "COMPLETED") {
      throw new Error("Remediation must be completed before retake");
    }
  }

  // Get weak objectives from diagnostic
  interface TagPerf {
    id: string;
    name: string;
    percentage: number;
  }
  const weakTopics = (attempt.diagnostic?.weakTopics as unknown as TagPerf[]) || [];
  const weakObjectiveIds = (
    (attempt.diagnostic?.weakObjectives as unknown as TagPerf[]) || []
  ).map((o) => o.id);

  // Find retake questions from the same assessment that cover weak areas
  // In a real implementation, this would pull from the question bank or generate via AI
  const originalQuestions = attempt.assessment.questions;

  // For MVP: select all questions (since we want same learning objectives)
  // Mark which ones are from weak areas
  const retakeQuestions = originalQuestions.map((q) => ({
    id: q.id,
    prompt: q.prompt,
    type: q.type,
    points: q.points,
    difficulty: q.difficulty,
    isWeakArea:
      q.topics.some((t) => weakTopics.some((wt) => wt.id === t.topicId)) ||
      q.objectives.some((o) => weakObjectiveIds.includes(o.learningObjectiveId)),
    source: "ORIGINAL_BANK" as const,
  }));

  const approvalStatus = policy.professorApprovalRequired
    ? "PENDING_REVIEW"
    : "AUTO_APPROVED";

  const retake = await db.retakeVersion.create({
    data: {
      assessmentId: attempt.assessmentId,
      sourceAttemptId: attemptId,
      approvalStatus,
      generatedQuestions: JSON.parse(JSON.stringify(retakeQuestions)),
      releasedAt: approvalStatus === "AUTO_APPROVED" ? new Date() : null,
    },
  });

  return retake;
}

export async function calculateGradeRecovery(
  originalAttemptId: string,
  retakeAttemptId: string
) {
  const [original, retake] = await Promise.all([
    db.assessmentAttempt.findUnique({
      where: { id: originalAttemptId },
      include: { assessment: { include: { policy: true } } },
    }),
    db.assessmentAttempt.findUnique({
      where: { id: retakeAttemptId },
    }),
  ]);

  if (!original || !retake || !original.assessment.policy) {
    throw new Error("Attempts or policy not found");
  }

  const policy = original.assessment.policy;
  if (!policy.pointsRecoveryEnabled) return null;

  const originalScore = original.percentage ?? 0;
  const retakeScore = retake.percentage ?? 0;
  const maxPossible = original.maxPossible ?? 100;

  let finalScore: number;
  let recoveredPoints: number;

  switch (policy.recoveryModel) {
    case "FULL_REPLACE":
      finalScore = retakeScore;
      recoveredPoints = Math.max(0, retakeScore - originalScore);
      break;
    case "BEST_SCORE": {
      finalScore = Math.max(originalScore, retakeScore);
      recoveredPoints = Math.max(0, finalScore - originalScore);
      break;
    }
    case "WEIGHTED_AVERAGE":
      finalScore = originalScore * 0.4 + retakeScore * 0.6;
      recoveredPoints = Math.max(0, finalScore - originalScore);
      break;
    case "PARTIAL_CREDIT": {
      const improvement = Math.max(0, retakeScore - originalScore);
      finalScore = originalScore + improvement * 0.5;
      recoveredPoints = improvement * 0.5;
      break;
    }
    case "CAPPED_IMPROVEMENT": {
      const cap = policy.recoveryCap ?? 85;
      finalScore = Math.min(cap, Math.max(originalScore, retakeScore));
      recoveredPoints = Math.max(0, finalScore - originalScore);
      break;
    }
    default:
      finalScore = originalScore;
      recoveredPoints = 0;
  }

  // Apply recovery cap if set
  if (policy.recoveryCap != null && finalScore > policy.recoveryCap) {
    finalScore = policy.recoveryCap;
    recoveredPoints = Math.max(0, finalScore - originalScore);
  }

  const record = await db.gradeRecoveryRecord.create({
    data: {
      attemptId: retakeAttemptId,
      studentId: retake.studentId,
      assessmentId: original.assessmentId,
      originalScore: (originalScore / 100) * maxPossible,
      retakeScore: (retakeScore / 100) * maxPossible,
      recoveredPoints: (recoveredPoints / 100) * maxPossible,
      finalScore: (finalScore / 100) * maxPossible,
      recoveryModel: policy.recoveryModel,
      ruleDetails: JSON.parse(
        JSON.stringify({
          originalPercentage: originalScore,
          retakePercentage: retakeScore,
          finalPercentage: finalScore,
          recoveredPercentagePoints: recoveredPoints,
          model: policy.recoveryModel,
          cap: policy.recoveryCap,
        })
      ),
    },
  });

  return record;
}
