import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { answerQuestion, advanceFromLearn } from "@/lib/services/session-engine";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  try {
    const { sessionId } = await params;
    const body = await req.json();

    // Special case: advancing from LEARN phase (no question to answer)
    if (body.advanceFromLearn) {
      const state = await advanceFromLearn(sessionId, userId);
      return NextResponse.json({ advanced: true, state });
    }

    const { questionId, selectedIndex, text, confidence, timeMs } = body as {
      questionId: string;
      selectedIndex?: number;
      text?: string;
      confidence: number;
      timeMs: number;
    };

    if (!questionId) {
      return apiError("questionId is required");
    }

    const feedback = await answerQuestion(sessionId, userId, questionId, {
      selectedIndex,
      text,
      confidence: confidence ?? 3,
      timeMs: timeMs ?? 0,
    });

    return NextResponse.json(feedback);
  } catch (err) {
    console.error("[sessions/answer]", err);
    return apiError("Failed to process answer", 500);
  }
}
