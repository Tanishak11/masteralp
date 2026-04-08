import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { generateDiagnosticProfile } from "@/lib/services/diagnostics";
import { generateRemediationPlan } from "@/lib/services/remediation";
import { generateStudyPlan } from "@/lib/services/study-plan";
import { logEvent } from "@/lib/services/events";
import {
  markStudyPlansStaleForStudent,
  clearStaleMarker,
} from "@/lib/services/study-plan-freshness";

export async function scoreAttempt(attemptId: string) {
  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      responses: { include: { question: true } },
      assessment: { include: { questions: true, course: { select: { id: true } } } },
    },
  });

  if (!attempt) throw new Error("Attempt not found");

  let totalAwarded = 0;
  const maxPossible = attempt.assessment.questions.reduce(
    (sum, q) => sum + q.points,
    0
  );

  for (const response of attempt.responses) {
    const question = response.question;
    let isCorrect = false;
    let awardedPoints = 0;

    const answer = response.answer;
    const answerKey = question.answerKey as Record<string, unknown> | null;

    switch (question.type) {
      case "MULTIPLE_CHOICE": {
        if (answerKey && answer != null) {
          const selectedIndex =
            typeof answer === "object" && answer !== null
              ? (answer as { selectedIndex?: number }).selectedIndex
              : answer;
          isCorrect = selectedIndex === answerKey.correctIndex;
        }
        break;
      }
      case "MULTIPLE_SELECT": {
        if (answerKey && answer != null) {
          const selected =
            typeof answer === "object" && answer !== null
              ? (answer as { selectedIndices?: number[] }).selectedIndices || []
              : [];
          const correct = (answerKey.correctIndices as number[]) || [];
          isCorrect =
            selected.length === correct.length &&
            selected.every((s: number) => correct.includes(s));
        }
        break;
      }
      case "TRUE_FALSE": {
        if (answerKey && answer != null) {
          const studentAnswer =
            typeof answer === "object" && answer !== null
              ? (answer as { value?: boolean }).value
              : answer;
          isCorrect = studentAnswer === answerKey.correct;
        }
        break;
      }
      case "SHORT_ANSWER": {
        if (answerKey && answer != null) {
          const studentText =
            typeof answer === "object" && answer !== null
              ? (answer as { text?: string }).text || ""
              : String(answer);
          const accepted =
            (answerKey.acceptedAnswers as string[]) || [];
          isCorrect = accepted.some(
            (a) => a.toLowerCase().trim() === studentText.toLowerCase().trim()
          );
        }
        break;
      }
      case "LONG_ANSWER": {
        if (answer) {
          const studentText =
            typeof answer === "object" && answer !== null
              ? (answer as { text?: string }).text || ""
              : String(answer);
          if (studentText.trim().length > 0) {
            if (response.aiScore != null) {
              awardedPoints = response.aiScore;
              isCorrect = response.aiScore >= question.points * 0.7;
            } else {
              awardedPoints = 0;
              isCorrect = false;
            }
          }
        }
        break;
      }
    }

    if (question.type !== "LONG_ANSWER") {
      awardedPoints = isCorrect ? question.points : 0;
    }

    totalAwarded += awardedPoints;

    await db.attemptResponse.update({
      where: { id: response.id },
      data: {
        isCorrect,
        awardedPoints,
      },
    });
  }

  const percentage = maxPossible > 0 ? (totalAwarded / maxPossible) * 100 : 0;

  await db.assessmentAttempt.update({
    where: { id: attemptId },
    data: {
      status: "GRADED",
      totalScore: totalAwarded,
      maxPossible,
      percentage,
    },
  });

  await logEvent({
    type: "ASSESSMENT_SUBMITTED",
    userId: attempt.studentId,
    assessmentId: attempt.assessmentId,
    courseId: attempt.assessment.course?.id,
    payload: {
      attemptId,
      totalScore: totalAwarded,
      maxPossible,
      percentage,
    },
  });

  try {
    await generateDiagnosticProfile(attemptId);
    await generateRemediationPlan(attemptId);
  } catch (err) {
    logger.error("Failed to generate diagnostic/remediation", { error: err instanceof Error ? err.message : String(err) });
  }

  // Mark study plan stale BEFORE attempting regeneration. If regeneration
  // fails, the marker persists so the next view can retry / show a banner.
  // On success, clear the marker for the regenerated plan.
  const courseId = attempt.assessment.course?.id;
  if (courseId) {
    await markStudyPlansStaleForStudent(
      attempt.studentId,
      courseId,
      "assessment_submitted",
      attemptId,
    ).catch((err) => {
      logger.warn("Failed to mark study plan stale", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  try {
    if (courseId) {
      const plan = await generateStudyPlan(attempt.studentId, courseId);
      if (plan?.id) {
        await clearStaleMarker(plan.id).catch(() => {});
      }
    }
  } catch (err) {
    logger.error("Failed to generate study plan", { error: err instanceof Error ? err.message : String(err) });
  }
}
