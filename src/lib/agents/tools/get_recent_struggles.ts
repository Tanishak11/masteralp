import { z } from "zod/v4";
import { db } from "@/lib/db";
import { defineTool } from "./registry";

/**
 * Surface a compact "where the student has been struggling" view by
 * stitching three signals the master tutor uses to answer questions like:
 *   - "Why did I get stuck this week?"
 *   - "What concept keeps tripping me up?"
 *   - "Should I be worried about the midterm?"
 *
 * The signals:
 *   1. Concepts at BEGINNING / DEVELOPING mastery with score < 60. These
 *      are the active wobbles — concepts the student has touched enough
 *      to register, but not enough to feel solid.
 *   2. Recent LearningEvent rows that are de-facto struggle markers
 *      (SESSION_ABANDONED, INTERVENTION_CREATED, REMEDIATION_STARTED,
 *      KNOWLEDGE_STATE_UPDATED with a downward delta in payload).
 *   3. Recent AttemptResponse rows where the misconception detector
 *      surfaced an `errorTag` — those are concrete mistake patterns.
 *
 * We deliberately don't try to "interpret" why the student struggled —
 * the agent can read the raw signals and respond in the student's
 * language. We just supply structured evidence.
 */
export const getRecentStrugglesTool = defineTool(
  "get_recent_struggles",
  "Get evidence of where the student has been struggling recently in this course: weak in-progress concepts, recent struggle-markers from the activity stream, and tagged mistakes from recent attempts. Use to inform answers about confidence, study priorities, or remediation.",
  z.object({
    /// How many days back to look at the activity stream. Default 14 —
    /// long enough to span a typical assignment cycle, short enough that
    /// stale events don't drown out the signal.
    days: z.number().int().min(1).max(30).optional(),
  }),
  async ({ days = 14 }, ctx) => {
    if (!ctx.courseId) {
      return { error: "no_course_in_context" } as const;
    }

    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const [weakConcepts, recentEvents, recentErrors] = await Promise.all([
      // 1. Wobbly in-progress concepts (BEGINNING or DEVELOPING + low score).
      db.conceptMastery.findMany({
        where: {
          studentId: ctx.studentId,
          courseId: ctx.courseId,
          level: { in: ["BEGINNING", "DEVELOPING"] },
          score: { lt: 60 },
        },
        select: {
          conceptId: true,
          score: true,
          updatedAt: true,
          concept: { select: { name: true } },
        },
        orderBy: { score: "asc" },
        take: 8,
      }),
      // 2. Struggle-marker events.
      db.learningEvent.findMany({
        where: {
          userId: ctx.studentId,
          courseId: ctx.courseId,
          createdAt: { gte: since },
          type: {
            in: [
              "SESSION_ABANDONED",
              "INTERVENTION_CREATED",
              "REMEDIATION_STARTED",
              "STREAK_BROKEN",
              "TEACH_BACK_SUBMITTED",
            ],
          },
        },
        select: {
          type: true,
          conceptId: true,
          topicId: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      // 3. Tagged mistakes from recent attempts (limit to recent
      //    submissions to keep the result compact).
      db.attemptResponse.findMany({
        where: {
          attempt: {
            studentId: ctx.studentId,
            assessment: { courseId: ctx.courseId },
            submittedAt: { gte: since },
          },
          isCorrect: false,
          errorTag: { not: null },
        },
        select: {
          errorType: true,
          errorTag: true,
          attempt: {
            select: {
              submittedAt: true,
              assessment: { select: { id: true, title: true } },
            },
          },
        },
        orderBy: { errorAnalyzedAt: "desc" },
        take: 12,
      }),
    ]);

    return {
      windowDays: days,
      weakInProgressConcepts: weakConcepts.map((c) => ({
        conceptId: c.conceptId,
        name: c.concept.name,
        masteryScore: c.score,
        lastUpdated: c.updatedAt.toISOString(),
      })),
      recentEvents: recentEvents.map((e) => ({
        type: e.type,
        conceptId: e.conceptId,
        topicId: e.topicId,
        at: e.createdAt.toISOString(),
      })),
      recentMistakes: recentErrors
        .filter((r) => r.attempt.submittedAt !== null)
        .map((r) => ({
          errorType: r.errorType,
          errorTag: r.errorTag,
          assessmentId: r.attempt.assessment.id,
          assessmentTitle: r.attempt.assessment.title,
          submittedAt: r.attempt.submittedAt!.toISOString(),
        })),
    };
  },
);
