import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getPreferences } from "@/lib/services/preferences";

/**
 * GET /api/student/pre-lecture — Phase 17 P17/4.
 *
 * Returns the next imminent lecture (kind=LECTURE on a SyllabusLesson)
 * scheduled within the next 6 hours, across the student's enrolled
 * courses. Powers the pre-lecture banner above /today's stack:
 * "Lecture in 6h: implicit differentiation."
 *
 * Pure DB read — Curator-driven prep prompt lands in P18.
 */

const PRE_LECTURE_WINDOW_MS = 6 * 60 * 60 * 1000;

export async function GET(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  // 2026-05 audit P0-6: optional course scope so the course-specific
  // Today page never surfaces another course's lecture banner.
  const scopedCourseId = new URL(req.url).searchParams.get("courseId");


  // Phase 24 (Pillar 10) — pause guard. The pre-lecture banner is a
  // nudge ("Lecture in 6h"); when paused via /coach > settings we
  // suppress it. Banner client treats `paused: true` like
  // `hasLecture: false` and renders nothing.
  const prefs = await getPreferences(userId).catch((err) => {
    logger.warn("/pre-lecture: preferences read failed", {
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  });
  if (prefs?.pauseUntil) {
    const pauseMs = new Date(prefs.pauseUntil).getTime();
    if (Number.isFinite(pauseMs) && pauseMs > Date.now()) {
      return NextResponse.json({ hasLecture: false, paused: true });
    }
  }

  const enrollments = await db.enrollment.findMany({
    where: {
      studentId: userId,
      ...(scopedCourseId ? { courseId: scopedCourseId } : {}),
    },
    select: { courseId: true },
  });
  if (enrollments.length === 0) {
    return NextResponse.json({ hasLecture: false });
  }

  const now = new Date();
  const windowEnd = new Date(now.getTime() + PRE_LECTURE_WINDOW_MS);

  const lesson = await db.syllabusLesson
    .findFirst({
      where: {
        kind: "LECTURE",
        scheduledAt: { gte: now, lte: windowEnd },
        syllabus: { courseId: { in: enrollments.map((e) => e.courseId) } },
      },
      orderBy: { scheduledAt: "asc" },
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

  if (!lesson || !lesson.scheduledAt) {
    return NextResponse.json({ hasLecture: false });
  }

  const minutesUntil = Math.max(
    0,
    Math.round((lesson.scheduledAt.getTime() - now.getTime()) / 60_000),
  );

  return NextResponse.json({
    hasLecture: true,
    lessonId: lesson.id,
    courseId: lesson.syllabus.courseId,
    courseTitle: lesson.syllabus.course.title,
    title: lesson.title,
    scheduledAt: lesson.scheduledAt.toISOString(),
    minutesUntil,
  });
}
