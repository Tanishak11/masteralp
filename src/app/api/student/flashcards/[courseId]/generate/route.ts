import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { generateFlashcardsForConcept } from "@/lib/services/flashcard-generator";

// POST /api/student/flashcards/[courseId]/generate
// Body: { conceptId?: string, count?: number, force?: boolean }
//
// Triggered by the "Generate more cards" button in flashcard review.
// If conceptId is omitted we pick a weak concept for the student
// automatically (lowest mastery first).

interface GenerateRequest {
  conceptId?: string;
  count?: number;
  force?: boolean;
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;
  let body: GenerateRequest;
  try {
    body = (await req.json()) as GenerateRequest;
  } catch {
    body = {};
  }

  const count = Math.min(Math.max(body.count ?? 5, 1), 15);

  // Pick a concept: explicit, or the student's weakest.
  let conceptId = body.conceptId;
  if (!conceptId) {
    const weakest = await db.conceptMastery.findFirst({
      where: { studentId: userId, courseId },
      orderBy: { score: "asc" },
      select: { conceptId: true },
    });
    if (weakest) conceptId = weakest.conceptId;
  }
  if (!conceptId) {
    // Fallback: first concept in the course.
    const first = await db.concept.findFirst({
      where: { courseId },
      orderBy: { sortOrder: "asc" },
      select: { id: true },
    });
    if (first) conceptId = first.id;
  }

  if (!conceptId) {
    return NextResponse.json(
      { error: "This course has no concepts yet." },
      { status: 400 },
    );
  }

  try {
    const result = await generateFlashcardsForConcept({
      conceptId,
      studentId: userId,
      count,
      force: body.force === true,
    });
    return NextResponse.json({
      conceptId,
      created: result.created,
    });
  } catch (err) {
    logger.error("Flashcard generation failed", {
      conceptId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Could not generate flashcards. Try again in a moment." },
      { status: 500 },
    );
  }
}
