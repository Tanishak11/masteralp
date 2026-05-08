import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import { coachConsolidationAgent } from "@/lib/agents/definitions/council/coach-consolidation";
import { getStudentTone } from "@/lib/services/emotional-tone";

/**
 * GET /api/student/lecture-consolidation/[lectureId] — Phase 18 P18/2.
 *
 * Drives the post-lecture consolidation surface. Returns:
 *   - the lesson metadata (title, course, scheduledAt)
 *   - the LectureMoment counts the student logged during class
 *   - up to 8 moments with their timestamps (newest first per type)
 *   - a Coach-written recap headline + a notebook keepsake line
 *
 * The Coach call is the only LLM hop — failing it falls back to a
 * deterministic recap so the page still renders.
 *
 * Returns:
 *   { ok: false }              — lesson missing or not enrolled
 *   {
 *     ok: true,
 *     lesson: { id, title, courseId, courseTitle, scheduledAt },
 *     counts: { confused, clicked, bookmarked, total },
 *     moments: [{ id, type, timestampMs, createdAt }],
 *     recap, notebookLine
 *   }
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ lectureId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { lectureId } = await params;

  const lesson = await db.syllabusLesson
    .findUnique({
      where: { id: lectureId },
      select: {
        id: true,
        title: true,
        scheduledAt: true,
        syllabus: {
          select: {
            courseId: true,
            course: { select: { title: true } },
          },
        },
      },
    })
    .catch(() => null);
  if (!lesson) return NextResponse.json({ ok: false }, { status: 404 });

  const enrollment = await db.enrollment
    .findUnique({
      where: {
        courseId_studentId: {
          courseId: lesson.syllabus.courseId,
          studentId: userId,
        },
      },
      select: { courseId: true },
    })
    .catch(() => null);
  if (!enrollment) return NextResponse.json({ ok: false }, { status: 403 });

  const moments = await db.lectureMoment
    .findMany({
      where: { studentId: userId, lectureId: lesson.id },
      orderBy: { timestampMs: "asc" },
      select: {
        id: true,
        type: true,
        timestampMs: true,
        createdAt: true,
      },
      take: 80,
    })
    .catch(() => []);

  const counts = {
    confused: moments.filter((m) => m.type === "CONFUSED").length,
    clicked: moments.filter((m) => m.type === "CLICKED").length,
    bookmarked: moments.filter((m) => m.type === "BOOKMARKED").length,
    total: moments.length,
  };

  const courseTitle = lesson.syllabus.course.title;
  let recap = fallbackRecap(lesson.title, counts);
  let notebookLine = fallbackNotebookLine(lesson.title);

  // Pillar 8 wire-up: read the student's tone preference and pass it
  // through. Default WARM matches the agent input-schema default.
  const tone = await getStudentTone(userId);

  try {
    const result = await councilCall({
      agent: coachConsolidationAgent,
      ctx: { studentId: userId, courseId: lesson.syllabus.courseId },
      input: {
        lessonTitle: lesson.title,
        courseName: courseTitle,
        confusedCount: counts.confused,
        clickedCount: counts.clicked,
        bookmarkedCount: counts.bookmarked,
        tone,
      },
    });
    recap = result.output.recap;
    notebookLine = result.output.notebookLine;
  } catch (err) {
    logger.warn("/lecture-consolidation: coach agent failed; using fallback", {
      lectureId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return NextResponse.json({
    ok: true,
    lesson: {
      id: lesson.id,
      title: lesson.title,
      courseId: lesson.syllabus.courseId,
      courseTitle,
      scheduledAt: lesson.scheduledAt?.toISOString() ?? null,
    },
    counts,
    moments: moments.map((m) => ({
      id: m.id,
      type: m.type,
      timestampMs: m.timestampMs,
      createdAt: m.createdAt.toISOString(),
    })),
    recap,
    notebookLine,
  });
}

function fallbackRecap(
  title: string,
  counts: { confused: number; clicked: number; bookmarked: number },
): string {
  const tail =
    counts.confused > 0
      ? `${counts.confused} confusion tap${counts.confused === 1 ? "" : "s"} to revisit.`
      : counts.clicked > 0
        ? `${counts.clicked} click${counts.clicked === 1 ? "" : "s"} worth locking in.`
        : "Quiet listen — worth one bookmark.";
  return `${title} done. ${tail}`.slice(0, 140);
}

function fallbackNotebookLine(title: string): string {
  return `Lecture takeaway: ${title}.`;
}
