import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";

/**
 * GET /api/student/lecture/[lectureId] — Phase 18 P18/1.
 *
 * Lookup metadata for a SyllabusLesson the student wants to attend in
 * the live `/student/lecture/[lectureId]` companion. Verifies the
 * student is enrolled in the lesson's course.
 *
 * Returns:
 *   { ok: false }        — lesson missing or student not enrolled
 *   { ok: true, lesson: { id, title, kind, scheduledAt, courseId, courseTitle } }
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
        kind: true,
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

  if (!lesson) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }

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

  if (!enrollment) {
    return NextResponse.json({ ok: false }, { status: 403 });
  }

  return NextResponse.json({
    ok: true,
    lesson: {
      id: lesson.id,
      title: lesson.title,
      kind: lesson.kind,
      scheduledAt: lesson.scheduledAt?.toISOString() ?? null,
      courseId: lesson.syllabus.courseId,
      courseTitle: lesson.syllabus.course.title,
    },
  });
}
