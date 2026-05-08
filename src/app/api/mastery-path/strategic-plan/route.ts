import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, isErrorResponse, requireAuth } from "@/lib/api-utils";
import {
  getStrategicPlan,
  refreshStrategicPlan,
} from "@/lib/services/strategic-plan";

const querySchema = z.object({ courseId: z.string().min(1) });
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
 * GET /api/mastery-path/strategic-plan?courseId=...
 *
 * Returns the cached week plan + exam runway for this student. If the
 * cache is stale (>24h) or absent, the Strategist regenerates inline.
 */
export async function GET(req: Request) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;

  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    courseId: url.searchParams.get("courseId") ?? undefined,
  });
  if (!parsed.success) return apiError("courseId is required");

  const enrollment = await loadEnrollment(auth.userId, parsed.data.courseId);
  if (!enrollment) return apiError("Not enrolled in this course", 404);

  try {
    const plan = await getStrategicPlan({
      studentId: auth.userId,
      courseId: enrollment.courseId,
      universityId: enrollment.course.universityId,
    });
    return NextResponse.json(plan);
  } catch (err) {
    logger.error("Strategic plan read failed", {
      userId: auth.userId,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Strategist failed — please retry", 503);
  }
}

/**
 * POST /api/mastery-path/strategic-plan { courseId, force? }
 * Forces a fresh Strategist run. Used by the "Refresh week plan"
 * action and by the nightly cron.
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
    const plan = await refreshStrategicPlan({
      studentId: auth.userId,
      courseId: enrollment.courseId,
      universityId: enrollment.course.universityId,
    });
    return NextResponse.json(plan);
  } catch (err) {
    logger.error("Strategic plan refresh failed", {
      userId: auth.userId,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Strategist failed — please retry", 503);
  }
}
