import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, isErrorResponse, requireAuth } from "@/lib/api-utils";
import { saveFollowUpReply, scoreTeachBack } from "@/lib/services/teach-back";

const bodySchema = z.object({
  sessionId: z.string().min(1),
  teachBackText: z.string().min(30).max(2000),
});

const followUpSchema = z.object({
  sessionId: z.string().min(1),
  followUpA: z.string().min(1).max(2000),
});

/**
 * GET /api/mastery-path/teach-back?sessionId=...
 * Returns the existing reflection score for a session, if any.
 */
export async function GET(req: Request) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;
  const url = new URL(req.url);
  const sessionId = url.searchParams.get("sessionId");
  if (!sessionId) return apiError("sessionId is required");

  const row = await db.reflectionScore.findUnique({
    where: { sessionId },
    select: {
      id: true,
      sessionId: true,
      studentId: true,
      teachBackText: true,
      mechanismScore: true,
      transferScore: true,
      terminologyScore: true,
      followUpQ: true,
      followUpA: true,
      followUpScore: true,
      scoredBy: true,
      createdAt: true,
    },
  });
  if (!row) return NextResponse.json({ score: null });
  if (row.studentId !== auth.userId) return apiError("forbidden", 403);
  return NextResponse.json({
    score: {
      ...row,
      overallScore:
        (row.mechanismScore + row.transferScore + row.terminologyScore) / 3,
      createdAt: row.createdAt.toISOString(),
    },
  });
}

/**
 * POST /api/mastery-path/teach-back
 *   { sessionId, teachBackText }
 *
 * Scores the teach-back via the LLM grader (with heuristic fallback)
 * and persists to ReflectionScore. Idempotent on sessionId.
 */
export async function POST(req: Request) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;

  const body: unknown = await req.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "invalid body — sessionId required and teach-back must be 30..2000 chars",
    );
  }

  // Confirm session ownership before grading.
  const session = await db.studySession.findUnique({
    where: { id: parsed.data.sessionId },
    select: { studentId: true, topicName: true, conceptId: true },
  });
  if (!session) return apiError("Session not found", 404);
  if (session.studentId !== auth.userId) return apiError("forbidden", 403);

  // Concept name (best-effort): StudySession only stores conceptId.
  let conceptName: string | null = null;
  if (session.conceptId) {
    const c = await db.concept.findUnique({
      where: { id: session.conceptId },
      select: { name: true },
    });
    conceptName = c?.name ?? null;
  }

  try {
    const result = await scoreTeachBack({
      sessionId: parsed.data.sessionId,
      studentId: auth.userId,
      teachBackText: parsed.data.teachBackText,
      conceptName,
      topicName: session.topicName ?? null,
    });
    return NextResponse.json({ score: result });
  } catch (err) {
    logger.error("teach-back POST failed", {
      userId: auth.userId,
      sessionId: parsed.data.sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Teach-back scoring failed — please retry", 503);
  }
}

/**
 * PATCH /api/mastery-path/teach-back
 *   { sessionId, followUpA }
 *
 * Saves the student's reply to the Socratic follow-up. No LLM call
 * this turn; future phases will grade the reply too.
 */
export async function PATCH(req: Request) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;

  const body: unknown = await req.json().catch(() => ({}));
  const parsed = followUpSchema.safeParse(body);
  if (!parsed.success) return apiError("invalid body");

  const ok = await saveFollowUpReply({
    sessionId: parsed.data.sessionId,
    studentId: auth.userId,
    followUpA: parsed.data.followUpA,
  });
  if (!ok) return apiError("No teach-back found for this session", 404);
  return NextResponse.json({ ok: true });
}
