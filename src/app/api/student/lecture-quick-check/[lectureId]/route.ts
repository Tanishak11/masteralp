import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import { lectureQuickCheckAgent } from "@/lib/agents/definitions/council/lecture-quick-check";

/**
 * POST /api/student/lecture-quick-check/[lectureId] — Phase 18 P18/3.
 *
 * Generates a single MCQ for the post-lecture consolidation screen,
 * calibrated to the student's tap pattern. The endpoint owns the
 * server-side scope check (enrollment + ownership of moments) and
 * the agent dispatch; the client is the answer-grader (compares the
 * picked index against `correctIndex`).
 *
 * Returns:
 *   { ok: false }                  — lesson missing or not enrolled
 *   { ok: true, question: { stem, options[], correctIndex, rationale } }
 */
export async function POST(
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
      where: { studentId: userId, lectureId },
      select: { type: true },
    })
    .catch(() => []);

  const counts = {
    confusedCount: moments.filter((m) => m.type === "CONFUSED").length,
    clickedCount: moments.filter((m) => m.type === "CLICKED").length,
    bookmarkedCount: moments.filter((m) => m.type === "BOOKMARKED").length,
  };

  try {
    const result = await councilCall({
      agent: lectureQuickCheckAgent,
      ctx: { studentId: userId, courseId: lesson.syllabus.courseId },
      input: {
        lessonTitle: lesson.title,
        courseName: lesson.syllabus.course.title,
        ...counts,
      },
    });

    return NextResponse.json({ ok: true, question: result.output });
  } catch (err) {
    logger.warn("/lecture-quick-check: agent failed", {
      lectureId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
