import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * /api/student/exam-runways/[examKeyDateId]/mock — Phase 20 (Pillar 6) P20/3b.
 *
 * GET  — Load the active uncompleted MockExamPaper for this exam.
 *        Stamps `servedAt = NOW()` on first load (idempotent — once
 *        served, the timestamp is the exam's start moment).
 * POST — Submit answers. Marks `completedAt`, scores MCQs, persists
 *        the per-question studentAnswer + isCorrect into the same
 *        `questions` JSON array. Open-response (SHORT_ANSWER /
 *        CONCEPT_CHECK) is *not* graded here — that lands with
 *        P20/3c (rubric grader + post-mortem).
 *
 * Auth: STUDENT, must own the paper (verified via runway enrollment).
 *
 * GET status codes:
 *   200  { ok: true, paper: { id, questions, timeLimitMinutes,
 *                              servedAt, examTitle, courseTitle } }
 *   403  { ok: false, reason: "not_enrolled" }
 *   404  { ok: false, reason: "not_found" | "no_paper" }
 *   410  { ok: false, reason: "expired" | "already_completed" }
 *
 * POST body: { answers: Array<{ index: number; choice: string | number }> }
 * POST status codes:
 *   200  { ok: true, scoreOverall: number | null, completedAt: string }
 *   400  { ok: false, reason: "invalid_body" }
 *   403  { ok: false, reason: "not_enrolled" }
 *   404  { ok: false, reason: "not_found" | "no_paper" }
 *   410  { ok: false, reason: "already_completed" }
 */

type MockQuestion = {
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

async function loadPaperContext(studentId: string, examKeyDateId: string) {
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

  if (!exam) return { ok: false as const, reason: "not_found" as const };

  const enrollment = await db.enrollment
    .findUnique({
      where: {
        courseId_studentId: { courseId: exam.syllabus.courseId, studentId },
      },
      select: { courseId: true },
    })
    .catch(() => null);
  if (!enrollment) return { ok: false as const, reason: "not_enrolled" as const };

  const paper = await db.mockExamPaper
    .findFirst({
      where: { studentId, examKeyDateId },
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

  if (!paper) return { ok: false as const, reason: "no_paper" as const };

  return { ok: true as const, exam, paper };
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ examKeyDateId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { examKeyDateId } = await params;
  const ctx = await loadPaperContext(userId, examKeyDateId);
  if (!ctx.ok) {
    const status =
      ctx.reason === "not_enrolled" ? 403 : 404;
    return NextResponse.json(
      { ok: false, reason: ctx.reason },
      { status },
    );
  }

  if (ctx.paper.completedAt) {
    return NextResponse.json(
      { ok: false, reason: "already_completed" },
      { status: 410 },
    );
  }

  // Stamp servedAt on first load — this is the exam's start moment,
  // which the client uses to compute the remaining time. Idempotent.
  let servedAt = ctx.paper.servedAt;
  if (!servedAt) {
    try {
      const updated = await db.mockExamPaper.update({
        where: { id: ctx.paper.id },
        data: { servedAt: new Date() },
        select: { servedAt: true },
      });
      servedAt = updated.servedAt;
    } catch (err) {
      logger.warn("mock-exam: servedAt stamp failed", {
        paperId: ctx.paper.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Strip answer keys from the wire payload — the client never sees
  // correctIndex / correctAnswer / explanation during the exam itself.
  // Those are restored at submit time on the server for scoring.
  const wireQuestions = (Array.isArray(ctx.paper.questions)
    ? (ctx.paper.questions as MockQuestion[])
    : []
  ).map((q) => ({
    type: q.type ?? "MULTIPLE_CHOICE",
    prompt: q.prompt ?? "",
    options: q.options ?? [],
    topic: q.topic ?? "",
    difficulty: q.difficulty ?? "MEDIUM",
  }));

  return NextResponse.json({
    ok: true,
    paper: {
      id: ctx.paper.id,
      questions: wireQuestions,
      timeLimitMinutes: ctx.paper.timeLimit,
      servedAt: servedAt?.toISOString() ?? null,
      examTitle: ctx.exam.title,
      courseTitle: ctx.exam.syllabus.course.title,
    },
  });
}

type SubmitBody = {
  answers?: Array<{ index?: number; choice?: string | number }>;
};

export async function POST(
  req: Request,
  { params }: { params: Promise<{ examKeyDateId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  let body: SubmitBody;
  try {
    body = (await req.json()) as SubmitBody;
  } catch {
    return NextResponse.json(
      { ok: false, reason: "invalid_body" },
      { status: 400 },
    );
  }
  if (!Array.isArray(body.answers)) {
    return NextResponse.json(
      { ok: false, reason: "invalid_body" },
      { status: 400 },
    );
  }

  const { examKeyDateId } = await params;
  const ctx = await loadPaperContext(userId, examKeyDateId);
  if (!ctx.ok) {
    const status = ctx.reason === "not_enrolled" ? 403 : 404;
    return NextResponse.json(
      { ok: false, reason: ctx.reason },
      { status },
    );
  }

  if (ctx.paper.completedAt) {
    return NextResponse.json(
      { ok: false, reason: "already_completed" },
      { status: 410 },
    );
  }

  const questions = Array.isArray(ctx.paper.questions)
    ? (ctx.paper.questions as MockQuestion[])
    : [];

  // Index answers by question position for O(1) lookup.
  const answerByIndex = new Map<number, string | number>();
  for (const a of body.answers) {
    if (typeof a?.index !== "number") continue;
    if (a.choice === undefined || a.choice === null) continue;
    answerByIndex.set(a.index, a.choice);
  }

  let mcqTotal = 0;
  let mcqCorrect = 0;

  const enriched: MockQuestion[] = questions.map((q, i) => {
    const isMcq =
      q.type === "MULTIPLE_CHOICE" || q.type === "TRUE_FALSE";
    const studentRaw = answerByIndex.get(i) ?? null;

    if (!isMcq) {
      // Open response: stash the answer, defer grading to P20/3c.
      return {
        ...q,
        studentAnswer: typeof studentRaw === "string" ? studentRaw : null,
        studentSelectedIndex: null,
        isCorrect: null,
      };
    }

    mcqTotal += 1;
    let selectedIndex: number | null = null;
    if (typeof studentRaw === "number") {
      selectedIndex = studentRaw;
    } else if (typeof studentRaw === "string") {
      // Allow string-form numeric choice for resilience.
      const parsed = Number.parseInt(studentRaw, 10);
      if (Number.isFinite(parsed)) selectedIndex = parsed;
    }

    let correct: boolean | null = null;
    if (selectedIndex !== null && typeof q.correctIndex === "number") {
      correct = selectedIndex === q.correctIndex;
      if (correct) mcqCorrect += 1;
    } else if (selectedIndex === null) {
      // Unanswered MCQ counts as incorrect for scoring purposes.
      correct = false;
    }

    return {
      ...q,
      studentAnswer: selectedIndex !== null ? String(selectedIndex) : null,
      studentSelectedIndex: selectedIndex,
      isCorrect: correct,
    };
  });

  const scoreOverall = mcqTotal > 0 ? mcqCorrect / mcqTotal : null;
  const completedAt = new Date();

  try {
    await db.mockExamPaper.update({
      where: { id: ctx.paper.id },
      data: {
        questions: enriched as unknown as object,
        completedAt,
        scoreOverall,
      },
    });
  } catch (err) {
    logger.error("mock-exam: submit persist failed", {
      paperId: ctx.paper.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { ok: false, reason: "persist_failed" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    ok: true,
    scoreOverall,
    completedAt: completedAt.toISOString(),
    mcqCorrect,
    mcqTotal,
  });
}
