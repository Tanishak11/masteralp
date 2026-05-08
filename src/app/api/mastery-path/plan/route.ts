import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, isErrorResponse, requireAuth } from "@/lib/api-utils";
import { getDirectorPlan } from "@/lib/agents/director/runner";

const querySchema = z.object({
  courseId: z.string().min(1),
});

const postBodySchema = z.object({
  courseId: z.string().min(1),
  force: z.boolean().optional(),
});

async function loadEnrollment(userId: string, courseId: string) {
  return db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: userId } },
    select: { courseId: true, course: { select: { universityId: true } } },
  });
}

/**
 * GET /api/mastery-path/plan?courseId=...
 * Returns the cached PathPlanner output (or freshly generates one if cache is empty).
 */
export async function GET(req: Request) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;

  const url = new URL(req.url);
  const parsed = querySchema.safeParse({ courseId: url.searchParams.get("courseId") ?? undefined });
  if (!parsed.success) return apiError("courseId is required");

  const enrollment = await loadEnrollment(auth.userId, parsed.data.courseId);
  if (!enrollment) return apiError("Not enrolled in this course", 404);

  try {
    const plan = await getDirectorPlan({
      studentId: auth.userId,
      courseId: enrollment.courseId,
      universityId: enrollment.course.universityId,
    });
    return NextResponse.json(plan);
  } catch (err) {
    logger.error("Path plan generation failed", {
      userId: auth.userId,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Path Planner failed — please retry", 503);
  }
}

/**
 * POST /api/mastery-path/plan { courseId, force? }
 * Forces a fresh plan generation, busting both cache layers. Used by the
 * "Refresh" button on the Today tab.
 */
export async function POST(req: Request) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;

  const body: unknown = await req.json().catch(() => ({}));
  const parsed = postBodySchema.safeParse(body);
  if (!parsed.success) return apiError("courseId is required");

  const enrollment = await loadEnrollment(auth.userId, parsed.data.courseId);
  if (!enrollment) return apiError("Not enrolled in this course", 404);

  try {
    const plan = await getDirectorPlan({
      studentId: auth.userId,
      courseId: enrollment.courseId,
      universityId: enrollment.course.universityId,
      force: parsed.data.force ?? true,
    });
    return NextResponse.json(plan);
  } catch (err) {
    logger.error("Path plan regeneration failed", {
      userId: auth.userId,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Path Planner failed — please retry", 503);
  }
}
