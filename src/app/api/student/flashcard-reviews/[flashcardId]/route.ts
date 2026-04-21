import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import {
  scheduleNext,
  newReviewState,
  type Grade,
} from "@/lib/services/flashcard-scheduler";

// POST /api/student/flashcards/[id]/review
// Body: { grade: 0 | 1 | 2 | 3 }
//
// Grades a flashcard and updates the SM-2 schedule. Creates the
// FlashcardReview row if it's the student's first time seeing this card.

interface ReviewRequest {
  grade: number;
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ flashcardId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { flashcardId: id } = await params;

  let body: ReviewRequest;
  try {
    body = (await req.json()) as ReviewRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (
    typeof body.grade !== "number" ||
    ![0, 1, 2, 3].includes(body.grade)
  ) {
    return NextResponse.json(
      { error: "grade must be 0, 1, 2, or 3" },
      { status: 400 },
    );
  }
  const grade = body.grade as Grade;

  // Verify the student can actually review this card (it belongs to a
  // course they're enrolled in).
  const flashcard = await db.flashcard.findUnique({
    where: { id },
    select: {
      id: true,
      courseId: true,
      course: {
        select: {
          enrollments: {
            where: { studentId: userId },
            select: { id: true },
            take: 1,
          },
        },
      },
    },
  });
  if (!flashcard) {
    return NextResponse.json({ error: "Flashcard not found" }, { status: 404 });
  }
  if (flashcard.course.enrollments.length === 0) {
    return NextResponse.json({ error: "Not enrolled in this course" }, { status: 403 });
  }

  // Fetch existing review state (or start fresh).
  const existing = await db.flashcardReview.findUnique({
    where: { flashcardId_studentId: { flashcardId: id, studentId: userId } },
  });

  const current = existing
    ? {
        easeFactor: existing.easeFactor,
        intervalDays: existing.intervalDays,
        repetitions: existing.repetitions,
        dueAt: existing.dueAt,
        lastReviewedAt: existing.lastReviewedAt,
        lastGrade: existing.lastGrade,
      }
    : newReviewState();

  const next = scheduleNext(current, grade);

  await db.flashcardReview.upsert({
    where: { flashcardId_studentId: { flashcardId: id, studentId: userId } },
    create: {
      flashcardId: id,
      studentId: userId,
      easeFactor: next.easeFactor,
      intervalDays: next.intervalDays,
      repetitions: next.repetitions,
      dueAt: next.dueAt,
      lastReviewedAt: next.lastReviewedAt,
      lastGrade: next.lastGrade,
    },
    update: {
      easeFactor: next.easeFactor,
      intervalDays: next.intervalDays,
      repetitions: next.repetitions,
      dueAt: next.dueAt,
      lastReviewedAt: next.lastReviewedAt,
      lastGrade: next.lastGrade,
    },
  });

  return NextResponse.json({
    flashcardId: id,
    nextDueAt: next.dueAt.toISOString(),
    intervalDays: next.intervalDays,
    easeFactor: next.easeFactor,
  });
}
