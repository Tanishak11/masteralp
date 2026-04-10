import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { generateDiagnosticProfile } from "@/lib/services/diagnostics";
import { generateRemediationPlan } from "@/lib/services/remediation";
import { generateStudyPlan } from "@/lib/services/study-plan";
import { materializeAttemptIntoStudyPlan } from "@/lib/services/materialize-attempt";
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
 * FAST enrichment — DB writes only. Runs INLINE in the submit route
 * BEFORE the response is sent so mastery, diagnostics, remediation, and
 * the stale marker are guaranteed committed before the student opens the
 * study plan. Total runtime on real data: ~1-3 seconds.
 *
 * Why this is separate from `enrichAttemptAsync`: fire-and-forget does
 * not survive on Vercel serverless (the function invocation is killed
 * the moment the HTTP response flushes). So any work that MUST persist
 * for the student's next page view has to run synchronously here.
 *
 * Steps:
 *  1. generateDiagnosticProfile — includes `updateAllMasteryForAttempt`
 *     which is what actually flows assessment results into the study
 *     plan's mastery model.
 *  2. generateRemediationPlan — populates the remediation plan the
 *     student sees after the attempt.
 *  3. markStudyPlansStaleForStudent — flags the plan so the next view
 *     shows a "refreshing" banner AND so the async regen pass below
 *     knows what to rebuild.
 */
export async function enrichAttemptSync(attemptId: string): Promise<void> {
  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId },
    select: {
      studentId: true,
      assessment: { select: { course: { select: { id: true } } } },
    },
  });
  if (!attempt) {
    logger.warn("enrichAttemptSync: attempt not found", { attemptId });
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

  // ── Materialise the attempt into the unified StudyPlan ──
  //
  // This is the fix for the two-pipeline problem: the dedicated
  // /student/study-plan tab used to render an empty state right after
  // submit because the LLM-rich generateStudyPlan() runs async via
  // `after()` and takes 60-120s. Now we also write deterministic
  // StudyMission rows INLINE here, using the diagnostic profile we
  // just created. The async pass still upgrades them to LLM-rich
  // versions afterwards.
  try {
    const result = await materializeAttemptIntoStudyPlan(attemptId);
    logger.info("enrichAttempt: materialised attempt", {
      attemptId,
      status: result.status,
      missionCount: result.missionCount,
    });
  } catch (err) {
    logger.error("enrichAttempt: materialise failed", {
      attemptId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  const courseId = attempt.assessment.course?.id;
  if (!courseId) return;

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
}

/**
 * SLOW enrichment — LLM-heavy study plan regeneration. MUST be invoked
 * via Next.js `after()` (or equivalent waitUntil-style API) so that on
 * Vercel the work keeps running after the response is sent. Never
 * throws.
 *
 * Runtime: ~60-120s because it fires multiple OpenAI calls to rebuild
 * the personalised mission list.
 */
export async function enrichAttemptAsync(attemptId: string): Promise<void> {
  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId },
    select: {
      studentId: true,
      assessment: { select: { course: { select: { id: true } } } },
    },
  });
  if (!attempt) return;

  const courseId = attempt.assessment.course?.id;
  if (!courseId) return;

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
 * Backwards-compatible wrapper. Runs the full pipeline (grade + sync +
 * async) in series. Slow (~2 min). Used only by admin reprocessing
 * scripts that have no serverless response-time constraints.
 */
export async function enrichAttemptAfterGrading(attemptId: string): Promise<void> {
  await enrichAttemptSync(attemptId);
  await enrichAttemptAsync(attemptId);
}

/**
 * Full pipeline wrapper for legacy callers. The submit route uses the
 * split sync/async versions directly.
 */
export async function scoreAttempt(attemptId: string): Promise<void> {
  await gradeAttempt(attemptId);
  await enrichAttemptAfterGrading(attemptId);
}
