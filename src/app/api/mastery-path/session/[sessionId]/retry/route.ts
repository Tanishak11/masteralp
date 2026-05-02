import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * POST /api/mastery-path/session/[sessionId]/retry — Phase 10e.2
 *
 * Clears the answer fields on a SessionQuestion so the student can
 * re-attempt it after viewing the Analysis Card. AttemptResponse
 * history rows are NOT touched — the Diagnostician needs the original
 * wrong-answer signal in its `recentResponses` window.
 *
 * Body: `{ sessionQuestionId: string }`.
 *
 * Returns: `{ ok: true }` on success, with the parent session id so
 * the client can invalidate its session-state query.
 */

type Body = {
  sessionQuestionId: string;
};

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { sessionId } = await params;

  let body: Body;
  try {
    body = (await _req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const sessionQuestionId = body.sessionQuestionId?.trim();
  if (!sessionQuestionId) {
    return NextResponse.json(
      { error: "sessionQuestionId is required" },
      { status: 400 },
    );
  }

  // Owner check — load the question with its parent session's studentId.
  const sq = await db.sessionQuestion.findUnique({
    where: { id: sessionQuestionId },
    include: {
      session: { select: { id: true, studentId: true } },
    },
  });
  if (!sq) {
    return NextResponse.json({ error: "question not found" }, { status: 404 });
  }
  if (sq.session.studentId !== userId) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (sq.session.id !== sessionId) {
    return NextResponse.json(
      { error: "question does not belong to this session" },
      { status: 400 },
    );
  }

  try {
    await db.sessionQuestion.update({
      where: { id: sessionQuestionId },
      data: {
        studentAnswer: null,
        selectedIndex: null,
        isCorrect: null,
        score: null,
        confidenceBefore: null,
        confidenceAfter: null,
        timeToAnswerMs: null,
        answeredAt: null,
        // analysisJson cleared so the next /analyze call re-generates
        // against the new attempt context. Prisma.DbNull sets the column
        // to SQL NULL (vs Prisma.JsonNull which would store the JSON
        // value `null`).
        analysisJson: Prisma.DbNull,
      },
    });
  } catch (err) {
    logger.error("/api/mastery-path/session/retry: update failed", {
      sessionQuestionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "could not reset the question" },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true, sessionId });
}
