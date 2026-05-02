import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { answerQuestionV3 } from "@/lib/services/session-engine-v3";

/**
 * POST /api/mastery-path/session/v3/[sessionId]/answer — Phase 10e.6
 *
 * Body: `{ questionId, selectedIndex?, text?, confidence, timeMs }`.
 *
 * Returns: `{ feedback: AnswerFeedback, state: SessionStateV3 }`.
 */

type Body = {
  questionId: string;
  selectedIndex?: number;
  text?: string;
  confidence: number;
  timeMs: number;
};

export async function POST(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { sessionId } = await params;

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  if (!body.questionId) {
    return NextResponse.json({ error: "questionId required" }, { status: 400 });
  }

  try {
    const result = await answerQuestionV3(sessionId, userId, body.questionId, {
      selectedIndex: body.selectedIndex,
      text: body.text,
      confidence: body.confidence ?? 3,
      timeMs: body.timeMs ?? 0,
    });
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === "forbidden") {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    logger.error("/api/mastery-path/session/v3/answer: failed", {
      sessionId,
      questionId: body.questionId,
      error: msg,
    });
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
