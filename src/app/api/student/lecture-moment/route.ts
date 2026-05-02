import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { requireAuth, isErrorResponse, parseBody } from "@/lib/api-utils";
import { db } from "@/lib/db";

/**
 * POST /api/student/lecture-moment — Phase 18 P18/1.
 *
 * Records a single in-lecture tap event (CONFUSED / CLICKED / BOOKMARKED)
 * against a SyllabusLesson, with an offset in ms from the lesson's
 * scheduled start. Lecture Copilot will later correlate the timestamp
 * to the matching LectureChunk; Diagnostician picks up CONFUSED moments
 * for the next session.
 *
 * Verifies enrollment via the lesson's syllabus.courseId so a student
 * can't write moments to a course they aren't in.
 *
 * Returns:
 *   { ok: false }                 — lesson missing or not enrolled
 *   { ok: true, momentId: string }
 */

const inputSchema = z.object({
  lectureId: z.string().min(1),
  type: z.enum(["CONFUSED", "CLICKED", "BOOKMARKED"]),
  timestampMs: z.number().int().nonnegative().max(24 * 60 * 60 * 1000),
  context: z.string().max(280).optional(),
});

export async function POST(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const parsed = await parseBody(req, inputSchema);
  if (parsed instanceof NextResponse) return parsed;

  const lesson = await db.syllabusLesson
    .findUnique({
      where: { id: parsed.lectureId },
      select: { syllabus: { select: { courseId: true } } },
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

  const moment = await db.lectureMoment.create({
    data: {
      studentId: userId,
      lectureId: parsed.lectureId,
      type: parsed.type,
      timestampMs: parsed.timestampMs,
      context: parsed.context ?? null,
    },
    select: { id: true },
  });

  return NextResponse.json({ ok: true, momentId: moment.id });
}
