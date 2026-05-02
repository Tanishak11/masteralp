import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";

/**
 * GET /api/student/notebook — Phase 19 P19/1.
 *
 * Lists the student's NotebookEntry rows grouped by course + week.
 * Reader for the bridge endpoint /api/student/notebook-entry shipped
 * in P18/2; this is the first surface the entries land on.
 *
 * Optional `?courseId=…` query narrows to a single course (the
 * /notebook page uses this when a course is picked in the sidebar).
 *
 * Out of scope here: edit, delete, search, export — these land in
 * P19 2/N once the read view stabilizes.
 *
 * Returns:
 *   {
 *     courses: [{
 *       courseId, courseTitle,
 *       weeks: [{
 *         weekIndex,
 *         entries: [{ id, lineMarkdown, source, authoredBy, createdAt, updatedAt, studentEdited }]
 *       }]
 *     }]
 *   }
 */
export async function GET(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { searchParams } = new URL(req.url);
  const courseFilter = searchParams.get("courseId");

  const enrollments = await db.enrollment.findMany({
    where: { studentId: userId },
    select: { courseId: true, course: { select: { title: true } } },
  });
  if (enrollments.length === 0) {
    return NextResponse.json({ courses: [] });
  }

  const courseIds = courseFilter
    ? enrollments
        .filter((e) => e.courseId === courseFilter)
        .map((e) => e.courseId)
    : enrollments.map((e) => e.courseId);

  if (courseIds.length === 0) {
    return NextResponse.json({ courses: [] });
  }

  const titleByCourse = new Map(
    enrollments.map((e) => [e.courseId, e.course.title]),
  );

  const entries = await db.notebookEntry
    .findMany({
      where: {
        studentId: userId,
        courseId: { in: courseIds },
        deletedAt: null,
      },
      orderBy: [
        { courseId: "asc" },
        { weekIndex: "desc" },
        { createdAt: "desc" },
      ],
      select: {
        id: true,
        courseId: true,
        weekIndex: true,
        lineMarkdown: true,
        source: true,
        authoredBy: true,
        studentEdited: true,
        createdAt: true,
        updatedAt: true,
      },
    })
    .catch(() => []);

  const grouped = new Map<
    string,
    Map<
      number,
      {
        id: string;
        lineMarkdown: string;
        source: unknown;
        authoredBy: "ATLAS" | "STUDENT";
        studentEdited: boolean;
        createdAt: string;
        updatedAt: string;
      }[]
    >
  >();

  for (const e of entries) {
    let byWeek = grouped.get(e.courseId);
    if (!byWeek) {
      byWeek = new Map();
      grouped.set(e.courseId, byWeek);
    }
    const list = byWeek.get(e.weekIndex) ?? [];
    list.push({
      id: e.id,
      lineMarkdown: e.lineMarkdown,
      source: e.source,
      authoredBy: e.authoredBy,
      studentEdited: e.studentEdited,
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
    });
    byWeek.set(e.weekIndex, list);
  }

  const courses = Array.from(grouped.entries())
    .map(([courseId, byWeek]) => ({
      courseId,
      courseTitle: titleByCourse.get(courseId) ?? "",
      weeks: Array.from(byWeek.entries())
        .map(([weekIndex, items]) => ({ weekIndex, entries: items }))
        .sort((a, b) => b.weekIndex - a.weekIndex),
    }))
    .sort((a, b) => a.courseTitle.localeCompare(b.courseTitle));

  return NextResponse.json({ courses });
}
