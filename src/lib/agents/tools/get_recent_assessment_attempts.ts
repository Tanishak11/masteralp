import { z } from "zod/v4";
import { db } from "@/lib/db";
import { defineTool } from "./registry";

/**
 * Pull the student's most recent assessment attempts in this course, with
 * per-question correctness and any error tags the misconception detector
 * surfaced. The master tutor uses this to ground answers like:
 *   - "What did I miss on the last quiz?"
 *   - "What kind of mistakes am I making?"
 *   - "Am I improving?"
 *
 * We deliberately return a compact, model-friendly shape: the per-response
 * detail is bounded (top 8 most-recent attempts × first 12 responses each)
 * so the tool result fits comfortably in a tool_result message.
 *
 * Skipped attempts (`status = IN_PROGRESS`) are excluded — they'd noise up
 * the model with non-actionable rows. We surface SUBMITTED, GRADED, and
 * REVIEWED only.
 */
export const getRecentAssessmentAttemptsTool = defineTool(
  "get_recent_assessment_attempts",
  "Get the student's most recent completed assessment attempts in this course, including per-question correctness, time spent, confidence, and error tags. Use to answer questions about recent performance, what was missed, or patterns in mistakes.",
  z.object({
    /// How many recent attempts to surface. Capped at 8 — beyond that the
    /// tool result balloons past what the model can usefully read.
    limit: z.number().int().min(1).max(8).optional(),
  }),
  async ({ limit = 5 }, ctx) => {
    if (!ctx.courseId) {
      return { error: "no_course_in_context" } as const;
    }

    const attempts = await db.assessmentAttempt.findMany({
      where: {
        studentId: ctx.studentId,
        assessment: { courseId: ctx.courseId },
        status: { in: ["SUBMITTED", "GRADED", "REVIEWED"] },
      },
      select: {
        id: true,
        status: true,
        startedAt: true,
        submittedAt: true,
        totalScore: true,
        maxPossible: true,
        percentage: true,
        duration: true,
        attemptType: true,
        assessment: {
          select: {
            id: true,
            title: true,
            type: true,
          },
        },
        responses: {
          select: {
            id: true,
            questionId: true,
            isCorrect: true,
            timeSpent: true,
            confidence: true,
            errorType: true,
            errorTag: true,
            awardedPoints: true,
            question: {
              select: {
                prompt: true,
                points: true,
                difficulty: true,
              },
            },
          },
          take: 12,
        },
      },
      orderBy: { submittedAt: "desc" },
      take: limit,
    });

    return {
      attempts: attempts.map((a) => ({
        attemptId: a.id,
        assessment: {
          id: a.assessment.id,
          title: a.assessment.title,
          type: a.assessment.type,
        },
        status: a.status,
        attemptType: a.attemptType,
        startedAt: a.startedAt.toISOString(),
        submittedAt: a.submittedAt?.toISOString() ?? null,
        totalScore: a.totalScore,
        maxPossible: a.maxPossible,
        percentage: a.percentage,
        durationSeconds: a.duration,
        responses: a.responses.map((r) => ({
          questionId: r.questionId,
          /// Trim the prompt — the model just needs enough to identify the
          /// question, not re-render it. 200 chars is plenty.
          promptPreview:
            r.question.prompt.length > 200
              ? r.question.prompt.slice(0, 197).trimEnd() + "…"
              : r.question.prompt,
          difficulty: r.question.difficulty,
          isCorrect: r.isCorrect,
          confidence: r.confidence,
          timeSpentSeconds: r.timeSpent,
          awardedPoints: r.awardedPoints,
          maxPoints: r.question.points,
          errorType: r.errorType,
          errorTag: r.errorTag,
        })),
      })),
    };
  },
);
