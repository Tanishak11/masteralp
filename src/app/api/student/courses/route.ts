import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

// ───────────────────────────────────────────────────────────────────────────
//  GET /api/student/courses
//
//  Returns the caller's enrolled courses with the minimal fields the
//  Mastery Path needs to render a baseline study path when the smart
//  study view returns zero plans (i.e. the student is enrolled but the
//  server hasn't built a StudyPlan for them yet).
// ───────────────────────────────────────────────────────────────────────────

export interface StudentCourseRow {
  id: string;
  code: string;
  title: string;
  hasSyllabus: boolean;
  currentWeekNumber: number | null;
}

export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const enrollments = await db.enrollment.findMany({
    where: { studentId: userId },
    include: {
      course: {
        include: {
          syllabus: {
            include: {
              weeks: {
                select: {
                  weekNumber: true,
                  startDate: true,
                  endDate: true,
                },
                orderBy: { weekNumber: "asc" },
              },
            },
          },
        },
      },
    },
    orderBy: { enrolledAt: "asc" },
  });

  const now = new Date();
  const rows: StudentCourseRow[] = enrollments.map(({ course }) => {
    const syllabus = course.syllabus;
    let currentWeekNumber: number | null = null;
    if (syllabus?.isPublished && syllabus.weeks?.length) {
      const hit = syllabus.weeks.find(
        (w) => new Date(w.startDate) <= now && now <= new Date(w.endDate)
      );
      currentWeekNumber = hit?.weekNumber ?? null;
    }
    return {
      id: course.id,
      code: course.code,
      title: course.title,
      hasSyllabus: Boolean(syllabus?.isPublished),
      currentWeekNumber,
    };
  });

  return NextResponse.json({ courses: rows });
}
