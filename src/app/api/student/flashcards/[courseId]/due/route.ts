import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

// GET /api/student/flashcards/[courseId]/due
//
// Returns the next batch of cards the student should review, up to
// `limit` items. Mix of:
//   • Cards with existing FlashcardReview rows where dueAt ≤ now (ordered
//     by dueAt ascending).
//   • Unseen cards (no review row yet) for this course — treated as due.
//
// Caps at 20 per call; the front-end loops until the queue is empty.

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;
  const url = new URL(req.url);
  const limit = Math.min(
    Math.max(parseInt(url.searchParams.get("limit") ?? "", 10) || DEFAULT_LIMIT, 1),
    MAX_LIMIT,
  );
  const conceptId = url.searchParams.get("conceptId") || undefined;

  // 1. Overdue / due reviewed cards
  const dueReviews = await db.flashcardReview.findMany({
    where: {
      studentId: userId,
      dueAt: { lte: new Date() },
      flashcard: {
        courseId,
        ...(conceptId ? { conceptId } : {}),
      },
    },
    orderBy: { dueAt: "asc" },
    take: limit,
    include: {
      flashcard: {
        select: {
          id: true,
          front: true,
          back: true,
          conceptId: true,
          concept: { select: { id: true, name: true } },
        },
      },
    },
  });

  type DueCard = {
    flashcardId: string;
    front: string;
    back: string;
    concept: { id: string; name: string } | null;
    state: "new" | "review";
    easeFactor: number;
    intervalDays: number;
    repetitions: number;
    dueAt: string;
  };

  const dueCards: DueCard[] = dueReviews.map((r) => ({
    flashcardId: r.flashcard.id,
    front: r.flashcard.front,
    back: r.flashcard.back,
    concept: r.flashcard.concept
      ? { id: r.flashcard.concept.id, name: r.flashcard.concept.name }
      : null,
    state: "review",
    easeFactor: r.easeFactor,
    intervalDays: r.intervalDays,
    repetitions: r.repetitions,
    dueAt: r.dueAt.toISOString(),
  }));

  // 2. If we still have room, pull unseen (no review) cards.
  const remaining = limit - dueCards.length;
  if (remaining > 0) {
    const unseen = await db.flashcard.findMany({
      where: {
        courseId,
        ...(conceptId ? { conceptId } : {}),
        reviews: { none: { studentId: userId } },
      },
      orderBy: { createdAt: "asc" },
      take: remaining,
      select: {
        id: true,
        front: true,
        back: true,
        conceptId: true,
        concept: { select: { id: true, name: true } },
      },
    });

    for (const c of unseen) {
      dueCards.push({
        flashcardId: c.id,
        front: c.front,
        back: c.back,
        concept: c.concept ? { id: c.concept.id, name: c.concept.name } : null,
        state: "new",
        easeFactor: 2.5,
        intervalDays: 0,
        repetitions: 0,
        dueAt: new Date().toISOString(),
      });
    }
  }

  // Queue stats for the "N cards due today" chip.
  const [totalDue, totalCards] = await Promise.all([
    db.flashcardReview.count({
      where: {
        studentId: userId,
        dueAt: { lte: new Date() },
        flashcard: { courseId },
      },
    }),
    db.flashcard.count({ where: { courseId } }),
  ]);

  // Count truly-unseen cards (not yet reviewed).
  const seenCount = await db.flashcardReview.count({
    where: { studentId: userId, flashcard: { courseId } },
  });
  const unseenCount = Math.max(0, totalCards - seenCount);

  return NextResponse.json({
    cards: dueCards,
    stats: {
      dueNow: totalDue + unseenCount,
      totalCards,
      unseen: unseenCount,
    },
  });
}
