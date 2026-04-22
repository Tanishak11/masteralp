import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  requireAuth,
  isErrorResponse,
  apiError,
} from "@/lib/api-utils";

/**
 * POST /api/ops/nps/seed — insert a manual NPS response.
 *
 * Body: { userId: string, score: 0..10, reasonText?: string,
 *          courseId?: string, source?: string }
 *
 * The in-product prompt trigger is deferred (product design decision).
 * This endpoint lets us seed the /ops/feedback dashboard with test data
 * and backfill historical surveys.
 */
export async function POST(req: Request) {
  const authResult = await requireAuth("MASTERALP_STAFF");
  if (isErrorResponse(authResult)) return authResult;

  let body: {
    userId?: string;
    score?: number;
    reasonText?: string;
    courseId?: string;
    source?: string;
  };
  try {
    body = await req.json();
  } catch {
    return apiError("Invalid JSON body", 400);
  }

  if (!body.userId) return apiError("userId is required", 400);
  if (
    typeof body.score !== "number" ||
    !Number.isInteger(body.score) ||
    body.score < 0 ||
    body.score > 10
  ) {
    return apiError("score must be integer 0..10", 400);
  }

  const user = await db.user.findUnique({
    where: { id: body.userId },
    select: { id: true, universityId: true },
  });
  if (!user) return apiError("userId does not match any user", 404);

  const created = await db.npsResponse.create({
    data: {
      userId: user.id,
      universityId: user.universityId,
      courseId: body.courseId ?? null,
      score: body.score,
      reasonText: body.reasonText?.trim() || null,
      source: body.source?.trim() || "manual",
    },
  });

  return NextResponse.json({ ok: true, response: created });
}
