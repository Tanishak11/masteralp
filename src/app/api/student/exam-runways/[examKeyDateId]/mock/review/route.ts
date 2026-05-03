import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";

/**
 * GET /api/student/exam-runways/[examKeyDateId]/mock/review
 * — Phase 20 (Pillar 6) P20/3c.
 *
 * Returns the *completed* mock-exam paper with the answer keys + the
 * student's answers exposed, for the post-mortem walkthrough at
 * /student/exam/[examKeyDateId]/mock/review.
 *
 * Distinct from `GET .../mock` (the take-the-exam endpoint) which
 * strips correctIndex/correctAnswer/explanation from the wire — this
 * route is the inverse: only safe to call once the exam is over.
 *
 * Status codes:
 *   200  { ok: true, paper: { ... full questions including answer key ... } }
 *   403  { ok: false, reason: "not_enrolled" }
 *   404  { ok: false, reason: "not_found" | "no_paper" }
 *   409  { ok: false, reason: "not_completed" } — paper exists but the
 *        student hasn't submitted yet; no review available.
 */

type StoredQuestion = {
  type?: string;
  prompt?: string;
  options?: string[];
  correctIndex?: number;
  correctAnswer?: string;
  explanation?: string;
  topic?: string;
  difficulty?: string;
  studentAnswer?: string | number | null;
  studentSelectedIndex?: number | null;
  isCorrect?: boolean | null;
};

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ examKeyDateId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { examKeyDateId } = await params;

  const exam = await db.syllabusKeyDate
    .findUnique({
      where: { id: examKeyDateId },
      select: {
        id: true,
        title: true,
        syllabus: {
          select: {
            courseId: true,
            course: { select: { title: true } },
          },
        },
      },
    })
    .catch(() => null);

  if (!exam) {
    return NextResponse.json(
      { ok: false, reason: "not_found" },
      { status: 404 },
    );
  }

  const enrollment = await db.enrollment
    .findUnique({
      where: {
        courseId_studentId: { courseId: exam.syllabus.courseId, studentId: userId },
      },
      select: { courseId: true },
    })
    .catch(() => null);
  if (!enrollment) {
    return NextResponse.json(
      { ok: false, reason: "not_enrolled" },
      { status: 403 },
    );
  }

  const paper = await db.mockExamPaper
    .findFirst({
      where: { studentId: userId, examKeyDateId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        questions: true,
        timeLimit: true,
        servedAt: true,
        completedAt: true,
        scoreOverall: true,
      },
    })
    .catch(() => null);

  if (!paper) {
    return NextResponse.json(
      { ok: false, reason: "no_paper" },
      { status: 404 },
    );
  }

  if (!paper.completedAt) {
    return NextResponse.json(
      { ok: false, reason: "not_completed" },
      { status: 409 },
    );
  }

  const stored = Array.isArray(paper.questions)
    ? (paper.questions as StoredQuestion[])
    : [];

  // Compute headline counts from the stored isCorrect flags so the
  // page never re-grades. Open-response questions (isCorrect === null)
  // are counted as ungraded — surfaced separately for honesty.
  let mcqCorrect = 0;
  let mcqTotal = 0;
  let ungraded = 0;
  for (const q of stored) {
    const isMcq = q.type === "MULTIPLE_CHOICE" || q.type === "TRUE_FALSE";
    if (!isMcq) {
      ungraded += 1;
      continue;
    }
    mcqTotal += 1;
    if (q.isCorrect === true) mcqCorrect += 1;
  }

  return NextResponse.json({
    ok: true,
    paper: {
      id: paper.id,
      questions: stored,
      timeLimitMinutes: paper.timeLimit,
      servedAt: paper.servedAt?.toISOString() ?? null,
      completedAt: paper.completedAt.toISOString(),
      scoreOverall: paper.scoreOverall,
      mcqCorrect,
      mcqTotal,
      ungradedCount: ungraded,
      examTitle: exam.title,
      courseTitle: exam.syllabus.course.title,
    },
  });
}
