import { z } from "zod/v4";
import { db } from "@/lib/db";
import { getStudentCourseMastery } from "@/lib/services/mastery";
import { defineTool } from "./registry";

/**
 * Snapshot of the student's current standing in a course: per-concept and
 * per-topic mastery scores plus the overall readiness rollup. The Path Planner
 * uses this as its primary signal for choosing a next action.
 *
 * Sorted ascending by score so the model sees the weakest items first.
 */
export const getMasterySnapshotTool = defineTool(
  "get_mastery_snapshot",
  "Get the student's current mastery scores per concept and topic, plus the overall course readiness score. Returns weakest items first.",
  z.object({}),
  async (_args, ctx) => {
    if (!ctx.courseId) {
      return { error: "No course in context" } as const;
    }
    const [mastery, readiness] = await Promise.all([
      getStudentCourseMastery(ctx.studentId, ctx.courseId),
      db.overallReadiness.findUnique({
        where: { studentId_courseId: { studentId: ctx.studentId, courseId: ctx.courseId } },
        select: { readinessScore: true, readinessLabel: true, updatedAt: true },
      }),
    ]);

    return {
      concepts: mastery.concepts.map((c) => ({
        conceptId: c.conceptId,
        name: c.concept.name,
        score: c.score,
        level: c.level,
        hasMisconceptions: c.hasMisconceptions,
        isUnstable: c.isUnstable,
      })),
      topics: mastery.topics.map((t) => ({
        topicId: t.topicId,
        name: t.topic.name,
        score: t.score,
        level: t.level,
      })),
      overall: readiness
        ? {
            score: readiness.readinessScore,
            label: readiness.readinessLabel,
            updatedAt: readiness.updatedAt.toISOString(),
          }
        : null,
    };
  },
);
