import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { askTutor, type TutorTurn } from "@/lib/services/concept-tutor";

// POST /api/student/tutor/[courseId]
//
// Retrieval-augmented tutor chat. Body:
//   { question: string, conceptId?: string, history?: TutorTurn[] }
//
// conceptId is optional — omit for course-wide scope. History is a short
// ephemeral trail sent from the client; we don't persist it.

interface TutorRequest {
  question: string;
  conceptId?: string;
  history?: TutorTurn[];
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  let body: TutorRequest;
  try {
    body = (await req.json()) as TutorRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const question = body.question?.trim();
  if (!question || question.length > 2000) {
    return NextResponse.json(
      { error: "Question is required (≤ 2000 chars)" },
      { status: 400 },
    );
  }

  const history = Array.isArray(body.history)
    ? body.history
        .filter(
          (t): t is TutorTurn =>
            !!t &&
            typeof (t as TutorTurn).content === "string" &&
            ((t as TutorTurn).role === "user" ||
              (t as TutorTurn).role === "assistant"),
        )
        .slice(-6)
    : [];

  try {
    const result = await askTutor({
      studentId: userId,
      courseId,
      conceptId: body.conceptId || null,
      question,
      history,
    });
    return NextResponse.json(result);
  } catch (err) {
    logger.error("Tutor error", {
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Tutor couldn't respond. Try again in a moment." },
      { status: 500 },
    );
  }
}
