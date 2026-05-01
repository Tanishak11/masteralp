import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { answerQuestion, advanceFromLearn } from "@/lib/services/session-engine";
import { db } from "@/lib/db";
import { decideNextPhase } from "@/lib/agents/director/session-loop";
import { logger } from "@/lib/logger";
import { ExtendedAnswerSchema } from "@/lib/types/sandbox";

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

    /// Phase 18 — optional extended-answer payload (CODE / MATH / PROOF /
    /// OPEN_RESPONSE_RUBRIC). Validated via the discriminated-union
    /// Zod schema; missing payload falls through to legacy MCQ/text grading.
    let extendedAnswer:
      | ReturnType<typeof ExtendedAnswerSchema.safeParse>
      | undefined;
    if (body.extendedAnswer !== undefined) {
      extendedAnswer = ExtendedAnswerSchema.safeParse(body.extendedAnswer);
      if (!extendedAnswer.success) {
        return apiError(
          `extendedAnswer failed validation: ${extendedAnswer.error.message.slice(0, 200)}`,
        );
      }
    }

    const feedback = await answerQuestion(sessionId, userId, questionId, {
      selectedIndex,
      text,
      extendedAnswer:
        extendedAnswer && extendedAnswer.success ? extendedAnswer.data : undefined,
      confidence: confidence ?? 3,
      timeMs: timeMs ?? 0,
    });

    // Phase 2 — Director in-session decision. Best-effort: a failure here
    // never breaks the answer flow. Reads the session row that
    // answerQuestion just updated, then asks the Director whether to
    // intervene. The decision is attached to the response so the
    // SessionPlayer can stream the reasoning ribbon.
    let directorIntervention: Awaited<ReturnType<typeof decideNextPhase>> = null;
    try {
      const updatedSession = await db.studySession.findUnique({
        where: { id: sessionId },
        select: {
          consecutiveCorrect: true,
          consecutiveWrong: true,
          repairCount: true,
        },
      });
      if (updatedSession) {
        directorIntervention = await decideNextPhase({
          sessionId,
          afterQuestionId: questionId,
          consecutiveCorrect: updatedSession.consecutiveCorrect,
          consecutiveWrong: updatedSession.consecutiveWrong,
          rescueCount: updatedSession.repairCount,
          nextDefaultPhase: feedback.nextPhase,
          lastTimeMs: timeMs ?? null,
        });
      }
    } catch (err) {
      logger.warn("[sessions/answer] director-loop failed (non-fatal)", {
        sessionId,
        error: err instanceof Error ? err.message : String(err),
      });
    }

    return NextResponse.json({ ...feedback, directorIntervention });
  } catch (err) {
    console.error("[sessions/answer]", err);
    return apiError("Failed to process answer", 500);
  }
}
