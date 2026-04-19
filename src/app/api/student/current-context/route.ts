import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { getCurrentWeek } from "@/lib/services/syllabus-context";
import { env } from "@/lib/env";

// ───────────────────────────────────────────────────────────────────────────
//  GET /api/student/current-context
//
//  Powers the sidebar `StudentContextChip`. Returns the caller's active
//  syllabus-backed courses with current-week info. When the student is
//  enrolled in exactly one ACTIVE course (= has published syllabus + today
//  inside term dates + not on a break week), the sidebar renders
//  "CS 47 · Week 3 of 15" under the brand. Multi-active students get a
//  per-course badge on `/student/courses` instead (handled client-side).
//
//  Feature gating: when SYLLABUS_UI_MODE !== "v2", returns an empty array
//  so the sidebar short-circuits without calling `getCurrentWeek` at all.
//  SYLLABUS_FEATURE flag is also respected because a "v2 UI + feature off"
//  config doesn't make sense.
// ───────────────────────────────────────────────────────────────────────────

interface ActiveCourseContext {
  courseId: string;
  courseCode: string;
  courseTitle: string;
  weekNumber: number;
  totalWeeks: number;
  weekTitle: string | null;
  weekStartDate: string; // ISO
  weekEndDate: string; // ISO
  daysIntoWeek: number;
}

export async function GET() {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  if (env.SYLLABUS_UI_MODE !== "v2" || env.SYLLABUS_FEATURE !== "on") {
    return NextResponse.json({ activeCourses: [] });
  }

  // Pull enrollments + syllabus + weeks in one nested query. We deliberately
  // avoid calling `getSyllabusCurrentWeekContext` N times — that helper also
  // loads concept/topic junctions we don't need for the chip.
  const enrollments = await db.enrollment.findMany({
    where: { studentId: userId },
    select: {
      course: {
        select: {
          id: true,
          code: true,
          title: true,
          syllabus: {
            select: {
              isPublished: true,
              termStartDate: true,
              termEndDate: true,
              timeZone: true,
              weeks: {
                orderBy: { weekNumber: "asc" },
                select: {
                  id: true,
                  weekNumber: true,
                  startDate: true,
                  endDate: true,
                  title: true,
                  isBreak: true,
                },
              },
            },
          },
        },
      },
    },
  });

  const now = new Date();
  const activeCourses: ActiveCourseContext[] = [];

  for (const e of enrollments) {
    const course = e.course;
    const s = course.syllabus;
    if (!s || !s.isPublished) continue;

    const current = getCurrentWeek(
      { id: "", termStartDate: s.termStartDate, termEndDate: s.termEndDate, timeZone: s.timeZone },
      // Cast: the select above omits relations we don't need — the pure
      // `getCurrentWeek` helper only reads start/end/isBreak, which are all present.
      s.weeks as unknown as Parameters<typeof getCurrentWeek>[1],
      now
    );

    // Active = inside term, on a real (non-break) week.
    if (current.reason !== "active") continue;
    const week = s.weeks.find((w) => w.id === current.weekId);
    if (!week) continue;

    const daysIntoWeek = Math.max(
      0,
      Math.min(
        6,
        Math.floor((now.getTime() - week.startDate.getTime()) / 86400_000)
      )
    );

    activeCourses.push({
      courseId: course.id,
      courseCode: course.code,
      courseTitle: course.title,
      weekNumber: week.weekNumber,
      totalWeeks: s.weeks.length,
      weekTitle: week.title,
      weekStartDate: week.startDate.toISOString(),
      weekEndDate: week.endDate.toISOString(),
      daysIntoWeek,
    });
  }

  return NextResponse.json({ activeCourses });
}
