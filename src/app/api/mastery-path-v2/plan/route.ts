import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, isErrorResponse, requireAuth } from "@/lib/api-utils";
import { isV2Enabled } from "@/lib/feature-flags";
import { getPathPlan } from "@/lib/agents/path-planner-runner";

const querySchema = z.object({
  courseId: z.string().optional(),
});

const postBodySchema = z.object({
  courseId: z.string().optional(),
  force: z.boolean().optional(),
});

async function resolveCourse(userId: string, requested?: string) {
  return db.enrollment.findFirst({
    where: requested
      ? { studentId: userId, courseId: requested }
      : { studentId: userId },
    orderBy: { enrolledAt: "desc" },
    select: { courseId: true, course: { select: { universityId: true } } },
  });
}

/**
 * GET /api/mastery-path-v2/plan?courseId=...
 * Returns the cached PathPlanner output (or freshly generates one if cache is empty).
 */
export async function GET(req: Request) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;
  if (!(await isV2Enabled(auth.userId))) return apiError("Not enabled", 403);

  const url = new URL(req.url);
  const parsed = querySchema.safeParse({ courseId: url.searchParams.get("courseId") ?? undefined });
  if (!parsed.success) return apiError("Bad query");

  const enrollment = await resolveCourse(auth.userId, parsed.data.courseId);
  if (!enrollment) return apiError("No enrollment found", 404);

  try {
    const plan = await getPathPlan({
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
 * POST /api/mastery-path-v2/plan { courseId?, force? }
 * Forces a fresh plan generation, busting both cache layers. Used by the
 * "Refresh" button on the Today tab.
 */
export async function POST(req: Request) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;
  if (!(await isV2Enabled(auth.userId))) return apiError("Not enabled", 403);

  const body: unknown = await req.json().catch(() => ({}));
  const parsed = postBodySchema.safeParse(body);
  if (!parsed.success) return apiError("Bad body");

  const enrollment = await resolveCourse(auth.userId, parsed.data.courseId);
  if (!enrollment) return apiError("No enrollment found", 404);

  try {
    const plan = await getPathPlan({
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
