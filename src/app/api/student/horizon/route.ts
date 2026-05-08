import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";

/**
 * GET /api/student/horizon — Phase 17 P17/3 + P17/6.
 *
 * Returns the next ~5 upcoming events across all the student's
 * enrolled courses, blending two sources:
 *   - `SyllabusKeyDate` (deadlines: quizzes, exams, project due dates,
 *     drop deadlines)
 *   - `SyllabusLesson` (class meetings of kind LECTURE / DISCUSSION /
 *     LAB / RECITATION / EXAM / REVIEW — i.e. anything except HOLIDAY
 *     and OTHER)
 *
 * No agent call — pure DB read. The Strategist-driven version (per
 * plan §4.1) lands in a follow-on slice.
 *
 * Returns:
 *   {
 *     items: [{
 *       id, title, date, type, kind, courseId, courseTitle,
 *       dayLabel: "Wed", monthDay: "May 4"
 *     }]
 *   }
 *   — `kind` is "DEADLINE" for SyllabusKeyDate rows and the
 *   SyllabusLessonKind for class meetings. Empty array when the
 *   student has no upcoming events.
 */

const HORIZON_LIMIT = 5;
const LESSON_KIND_WHITELIST = [
  "LECTURE",
  "DISCUSSION",
  "LAB",
  "RECITATION",
  "EXAM",
  "REVIEW",
] as const;

type HorizonItem = {
  id: string;
  title: string;
  date: string;
  type: string;
  kind: "DEADLINE" | (typeof LESSON_KIND_WHITELIST)[number];
  courseId: string;
  courseTitle: string;
  dayLabel: string;
  monthDay: string;
};

export async function GET(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  // Optional `?courseId=…` filter — used by the course-scoped Today
  // tab so the horizon never bleeds another course's events into a
  // course-specific page.
  const { searchParams } = new URL(req.url);
  const courseFilter = searchParams.get("courseId");

  const enrollments = await db.enrollment.findMany({
    where: {
      studentId: userId,
      ...(courseFilter ? { courseId: courseFilter } : {}),
    },
    select: { courseId: true, course: { select: { title: true } } },
  });

  if (enrollments.length === 0) {
    return NextResponse.json({ items: [] });
  }

  const courseTitleById = new Map(
    enrollments.map((e) => [e.courseId, e.course.title]),
  );
  const courseIds = enrollments.map((e) => e.courseId);

  const now = new Date();
  const [keyDates, lessons] = await Promise.all([
    db.syllabusKeyDate
      .findMany({
        where: {
          date: { gte: now },
          syllabus: { courseId: { in: courseIds } },
        },
        orderBy: { date: "asc" },
        take: HORIZON_LIMIT * 2,
        select: {
          id: true,
          title: true,
          date: true,
          type: true,
          syllabus: { select: { courseId: true } },
        },
      })
      .catch(() => []),
    db.syllabusLesson
      .findMany({
        where: {
          scheduledAt: { gte: now },
          kind: { in: [...LESSON_KIND_WHITELIST] },
          syllabus: { courseId: { in: courseIds } },
        },
        orderBy: { scheduledAt: "asc" },
        take: HORIZON_LIMIT * 2,
        select: {
          id: true,
          title: true,
          scheduledAt: true,
          kind: true,
          syllabus: { select: { courseId: true } },
        },
      })
      .catch(() => []),
  ]);

  const merged: HorizonItem[] = [
    ...keyDates.map<HorizonItem>((kd) => {
      const courseId = kd.syllabus.courseId;
      return {
        id: `kd:${kd.id}`,
        title: kd.title,
        date: kd.date.toISOString(),
        type: kd.type,
        kind: "DEADLINE",
        courseId,
        courseTitle: courseTitleById.get(courseId) ?? "",
        dayLabel: kd.date.toLocaleDateString("en-US", { weekday: "short" }),
        monthDay: kd.date.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }),
      };
    }),
    ...lessons.flatMap<HorizonItem>((l) => {
      if (!l.scheduledAt) return [];
      const courseId = l.syllabus.courseId;
      return [{
        id: `ls:${l.id}`,
        title: l.title,
        date: l.scheduledAt.toISOString(),
        type: l.kind,
        kind: l.kind as HorizonItem["kind"],
        courseId,
        courseTitle: courseTitleById.get(courseId) ?? "",
        dayLabel: l.scheduledAt.toLocaleDateString("en-US", {
          weekday: "short",
        }),
        monthDay: l.scheduledAt.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        }),
      }];
    }),
  ];

  merged.sort((a, b) => a.date.localeCompare(b.date));
  const items = merged.slice(0, HORIZON_LIMIT);

  return NextResponse.json({ items });
}
