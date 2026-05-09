import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, isErrorResponse, requireAuth } from "@/lib/api-utils";

/**
 * POST /api/study-plan/:courseId/start-next-action
 *
 * Marks the student's currently-active StudyPlanRecommendation as
 * "started" and returns a hint about where the UI should navigate.
 *
 * V1 navigation: just returns the recommendation row. The client owns
 * routing — it can decide to open a session, scroll to materials, or
 * push a Tutor surface. We deliberately don't return a server-decided
 * URL because (a) the V1 plan is one-day-best-move and the action is
 * always "start studying X concept", which the client already knows how
 * to handle; (b) the routing logic for richer next-step kinds (review
 * vs mission vs session) belongs with the Tactician's `bestNextAction.kind`
 * mapping that already lives client-side.
 */

const bodySchema = z
  .object({
    recommendationId: z.string().min(1).optional(),
  })
  .strict();

async function loadEnrollment(userId: string, courseId: string) {
  return db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: userId } },
    select: { courseId: true },
  });
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ courseId: string }> },
) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;

  const { courseId } = await ctx.params;
  if (!courseId) return apiError("courseId is required");

  const enrollment = await loadEnrollment(auth.userId, courseId);
  if (!enrollment) return apiError("Not enrolled in this course", 404);

  const body: unknown = await req.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return apiError("invalid body");

  // Look up the recommendation. If the client passes an explicit id,
  // verify the row belongs to this student + course (defensive: no
  // cross-student access via guessing ids). Otherwise pick the active row.
  const recommendation = await (parsed.data.recommendationId
    ? db.studyPlanRecommendation.findFirst({
        where: {
          id: parsed.data.recommendationId,
          studentId: auth.userId,
          courseId: enrollment.courseId,
        },
      })
    : db.studyPlanRecommendation.findFirst({
        where: {
          studentId: auth.userId,
          courseId: enrollment.courseId,
          status: "active",
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: "desc" },
      }));

  if (!recommendation) {
    return apiError("No active study plan recommendation to start", 404);
  }

  // Idempotent: if already started (or completed), return as-is. We
  // don't backtrack `completed` → `started`.
  if (recommendation.status === "active") {
    try {
      const updated = await db.studyPlanRecommendation.update({
        where: { id: recommendation.id },
        data: { status: "started", startedAt: new Date() },
      });
      logger.info("study-plan: started", {
        userId: auth.userId,
        courseId: enrollment.courseId,
        recommendationId: updated.id,
      });
      return NextResponse.json(
        { recommendation: updated },
        {
          headers: {
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
          },
        },
      );
    } catch (err) {
      logger.error("study-plan: start-next-action failed", {
        userId: auth.userId,
        courseId: enrollment.courseId,
        recommendationId: recommendation.id,
        error: err instanceof Error ? err.message : String(err),
      });
      return apiError("Could not start the recommendation — please retry", 503);
    }
  }

  return NextResponse.json(
    { recommendation, alreadyStarted: true },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      },
    },
  );
}
