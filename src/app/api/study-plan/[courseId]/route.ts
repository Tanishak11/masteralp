import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, isErrorResponse, requireAuth } from "@/lib/api-utils";
import { getDirectorPlan } from "@/lib/agents/director/runner";

/**
 * GET /api/study-plan/:courseId
 *
 * V1 read-only by default. Returns the active StudyPlanRecommendation for
 * the (student, courseId) pair, or 404 when none exists yet.
 *
 * `?force=1` triggers a fresh `getDirectorPlan` call (which, when
 * ATLAS_COUNCIL_SESSION_V1 is on, also runs the Atlas Conductor council
 * session and persists a new recommendation row). On a refresh, the
 * response always reflects the just-persisted row.
 *
 * Cache headers: ALWAYS no-store. The plan is per-student and the
 * `?force=1` semantics depend on never being served from a CDN/browser
 * cache. This route is invoked on cold loads and explicit refreshes
 * only — there's nothing to gain from caching it.
 */

// Per-student rate-limit window for ?force=1 refreshes. V1 is intentionally
// loose; tighten when we see misuse.
const FORCE_REFRESH_COOLDOWN_MS = 30_000;
const lastForceAt = new Map<string, number>();

const querySchema = z.object({
  force: z
    .enum(["0", "1"])
    .optional()
    .transform((v) => v === "1"),
});

async function loadEnrollment(userId: string, courseId: string) {
  return db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: userId } },
    select: { courseId: true, course: { select: { universityId: true } } },
  });
}

function noStoreJson<T>(payload: T, init?: { status?: number }): NextResponse {
  return NextResponse.json(payload, {
    status: init?.status ?? 200,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      Pragma: "no-cache",
      Expires: "0",
    },
  });
}

export async function GET(
  req: Request,
  ctx: { params: Promise<{ courseId: string }> },
) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;

  const { courseId } = await ctx.params;
  if (!courseId) return apiError("courseId is required");

  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    force: url.searchParams.get("force") ?? undefined,
  });
  if (!parsed.success) return apiError("invalid query");
  const force = parsed.data.force === true;

  const enrollment = await loadEnrollment(auth.userId, courseId);
  if (!enrollment) return apiError("Not enrolled in this course", 404);

  // ─── Force refresh path ─────────────────────────────────────
  if (force) {
    const cooldownKey = `${auth.userId}:${courseId}`;
    const last = lastForceAt.get(cooldownKey) ?? 0;
    if (Date.now() - last < FORCE_REFRESH_COOLDOWN_MS) {
      return noStoreJson(
        {
          error: "rate_limited",
          message: `Refresh available again in ${Math.ceil(
            (FORCE_REFRESH_COOLDOWN_MS - (Date.now() - last)) / 1000,
          )}s`,
        },
        { status: 429 },
      );
    }
    lastForceAt.set(cooldownKey, Date.now());

    try {
      const result = await getDirectorPlan({
        studentId: auth.userId,
        courseId: enrollment.courseId,
        universityId: enrollment.course.universityId,
        force: true,
      });

      // When the council session ran, the recommendation has been
      // persisted by `runCouncilSession`. Look it up and return.
      // When the flag is off (no conductorOutput on the result), fall
      // through to the legacy lookup below — there will be no
      // recommendation, so we return 404 with the legacy plan attached.
      if (result.recommendationId) {
        const rec = await db.studyPlanRecommendation.findUnique({
          where: { id: result.recommendationId },
        });
        if (rec) {
          return noStoreJson({
            recommendation: rec,
            source: "fresh",
            generatedAt: result.generatedAt,
          });
        }
      }

      // Flag-off or council errored — surface the legacy plan shape so
      // the UI can still render today's hero. The new fields are null.
      return noStoreJson({
        recommendation: null,
        source: "legacy",
        generatedAt: result.generatedAt,
        legacyPlan: result.payload,
      });
    } catch (err) {
      logger.error("study-plan: refresh failed", {
        userId: auth.userId,
        courseId: enrollment.courseId,
        error: err instanceof Error ? err.message : String(err),
      });
      return apiError("Study plan refresh failed — please retry", 503);
    }
  }

  // ─── Read-only path (default) ───────────────────────────────
  try {
    const recommendation = await db.studyPlanRecommendation.findFirst({
      where: {
        studentId: auth.userId,
        courseId: enrollment.courseId,
        status: { in: ["active", "started"] },
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });

    if (recommendation) {
      return noStoreJson({
        recommendation,
        source: "cached",
        generatedAt: recommendation.createdAt.toISOString(),
      });
    }

    // No active recommendation — return 404 so the client knows it must
    // POST `?force=1` (or wait for the next event-driven refresh) to
    // generate one. We do NOT auto-generate on a plain GET — that would
    // make every cold page load incur model cost, which is exactly the
    // behavior the user pushed back on.
    return noStoreJson(
      {
        recommendation: null,
        message:
          "No active study plan recommendation. Refresh with ?force=1 to generate.",
      },
      { status: 404 },
    );
  } catch (err) {
    logger.error("study-plan: read failed", {
      userId: auth.userId,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Study plan lookup failed", 503);
  }
}
