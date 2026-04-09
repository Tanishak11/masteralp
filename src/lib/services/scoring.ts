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

// ───────────────────────────────────────────────────────────────────────────
//  scoring.ts
//
//  TWO-STAGE SCORING (the fix for the 2.6-minute submit hang)
//
//  Stage A — `gradeAttempt(attemptId)` — purely deterministic, fast.
//    - Walks the responses, marks each one isCorrect / awardedPoints
//    - Updates attempt totals and sets status = GRADED
//    - Logs the ASSESSMENT_SUBMITTED event
//    - Returns in < 1 second
//
//  Stage B — `enrichAttemptAfterGrading(attemptId)` — slow AI work,
//    runs in the background after the response has been sent to the
//    student. Includes:
//      - generateDiagnosticProfile (mastery + signal classification)
//      - generateRemediationPlan
//      - markStudyPlansStaleForStudent
//      - generateStudyPlan (multiple LLM calls; this was the 2-min path)
//      - clearStaleMarker on success
//    Failures here are logged but never block the student from seeing
//    their grade.
//
//  Backwards-compat shim `scoreAttempt` is kept so any existing callers
//  that still want the full pipeline can opt in by awaiting it; the
//  submit route uses the fast path explicitly.
// ───────────────────────────────────────────────────────────────────────────

interface GradeResult {
  totalAwarded: number;
  maxPossible: number;
  percentage: number;
}

export async function gradeAttempt(attemptId: string): Promise<GradeResult> {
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

  return { totalAwarded, maxPossible, percentage };
}

/**
 * Background enrichment that runs AFTER the student has already received
 * their grade. Generates diagnostic profile, remediation plan, and a fresh
 * study plan. NEVER throws — all failures are logged.
 *
 * Safe to call as a fire-and-forget from the submit route.
 */
export async function enrichAttemptAfterGrading(attemptId: string): Promise<void> {
  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId },
    select: {
      studentId: true,
      assessment: { select: { course: { select: { id: true } } } },
    },
  });
  if (!attempt) {
    logger.warn("enrichAttemptAfterGrading: attempt not found", { attemptId });
    return;
  }

  try {
    await generateDiagnosticProfile(attemptId);
  } catch (err) {
    logger.error("enrichAttempt: diagnostic profile failed", {
      attemptId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  try {
    await generateRemediationPlan(attemptId);
  } catch (err) {
    logger.error("enrichAttempt: remediation plan failed", {
      attemptId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  const courseId = attempt.assessment.course?.id;
  if (!courseId) return;

  // Mark stale BEFORE attempting regeneration so a banner can render
  // if the regen call dies mid-flight.
  await markStudyPlansStaleForStudent(
    attempt.studentId,
    courseId,
    "assessment_submitted",
    attemptId
  ).catch((err) => {
    logger.warn("enrichAttempt: stale-mark failed", {
      attemptId,
      error: err instanceof Error ? err.message : String(err),
    });
  });

  try {
    const plan = await generateStudyPlan(attempt.studentId, courseId);
    if (plan?.id) {
      await clearStaleMarker(plan.id).catch(() => {});
    }
  } catch (err) {
    logger.error("enrichAttempt: study plan generation failed", {
      attemptId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Backwards-compatible wrapper. Runs the full pipeline in series. Slow.
 * The submit route uses `gradeAttempt` + fire-and-forget enrichment
 * instead — this exists only for callers that explicitly need the full
 * synchronous pipeline (e.g., admin-side reprocessing scripts).
 */
export async function scoreAttempt(attemptId: string): Promise<void> {
  await gradeAttempt(attemptId);
  await enrichAttemptAfterGrading(attemptId);
}
