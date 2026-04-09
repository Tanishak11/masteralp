import { NextResponse } from "next/server";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { gradePracticeAnswer } from "@/lib/services/practice-session";

// ───────────────────────────────────────────────────────────────────────────
//  POST /api/student/practice-grade
//
//  Input:  { sessionId, questionIndex, selectedIndex? | text? }
//  Output: { isCorrect, correctIndex, correctAnswer, explanation }
//
//  The entire point of this route is to keep answer keys server-side. The
//  client never has the full answer sheet — it posts one guess at a time
//  and gets back the verdict + explanation for just that question.
// ───────────────────────────────────────────────────────────────────────────

export async function POST(req: Request) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  try {
    const body = await req.json();
    const { sessionId, questionIndex, selectedIndex, text } = body as {
      sessionId?: string;
      questionIndex?: number;
      selectedIndex?: number;
      text?: string;
    };

    if (!sessionId || typeof sessionId !== "string") {
      return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
    }
    if (typeof questionIndex !== "number" || questionIndex < 0) {
      return NextResponse.json({ error: "questionIndex is required" }, { status: 400 });
    }

    const result = await gradePracticeAnswer(sessionId, userId, questionIndex, {
      selectedIndex,
      text,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 404 });
    }

    return NextResponse.json(result.result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Grading failed" },
      { status: 500 }
    );
  }
}
