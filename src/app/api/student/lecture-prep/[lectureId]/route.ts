import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import { lecturePrepAgent } from "@/lib/agents/definitions/council/lecture-prep";

/**
 * POST /api/student/lecture-prep/[lectureId] — Phase 18 Act 1.
 *
 * Generates the pre-lecture 4-minute prep payload for the
 * `/student/lecture/[id]/prep` surface: one Coach-voiced primer +
 * 3 prereq priming MCQs anchored on the lesson title and course
 * name.
 *
 * Returns:
 *   { ok: false }                 — lesson missing or not enrolled
 *   { ok: true, lesson, prep }    — lesson + agent-generated payload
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

  try {
    const result = await councilCall({
      agent: lecturePrepAgent,
      ctx: { studentId: userId, courseId: lesson.syllabus.courseId },
      input: {
        lessonTitle: lesson.title,
        courseName: lesson.syllabus.course.title,
      },
    });
    return NextResponse.json({
      ok: true,
      lesson: {
        id: lesson.id,
        title: lesson.title,
        courseId: lesson.syllabus.courseId,
        courseTitle: lesson.syllabus.course.title,
        scheduledAt: lesson.scheduledAt?.toISOString() ?? null,
      },
      prep: result.output,
    });
  } catch (err) {
    logger.warn("/lecture-prep: agent failed", {
      lectureId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
