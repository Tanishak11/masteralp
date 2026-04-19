import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { getWeekOverview } from "@/lib/services/syllabus-week-overview";

// ───────────────────────────────────────────────────────────────────────────
//  GET /api/courses/[courseId]/week-overview?week=<N|current>&view=<professor>
//
//  Bundles everything the week-first class home needs (week + lessons with
//  material counts + deliverables + the caller's mastery in those concepts)
//  into one call. Replaces ~6 parallel Prisma queries the old page was doing.
//
//  Access:
//    - Students: must have an Enrollment row for the course; mastery is
//      scoped to their studentId.
//    - Professors: must own the course (professorId = userId); when they
//      pass `?view=professor`, mastery is omitted (Phase 3 will add class
//      aggregates via a separate branch).
//
//  Returns 404 when the course has no published syllabus OR the requested
//  week doesn't exist. The client renders the v1 fallback on 404.
// ───────────────────────────────────────────────────────────────────────────

export async function GET(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const { courseId } = await params;
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const [enrollment, ownsCourse] = await Promise.all([
    db.enrollment.findFirst({
      where: { courseId, studentId: userId },
      select: { id: true },
    }),
    db.course.findFirst({
      where: { id: courseId, professorId: userId },
      select: { id: true },
    }),
  ]);
  if (!enrollment && !ownsCourse) return apiError("Course not found", 404);

  const url = new URL(req.url);
  const weekParam = url.searchParams.get("week") ?? "current";
  const view = url.searchParams.get("view"); // "professor" for prof overview
  const professorView = view === "professor" && Boolean(ownsCourse);

  let weekNumber: number | "current";
  if (weekParam === "current") {
    weekNumber = "current";
  } else {
    const parsed = Number.parseInt(weekParam, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      return apiError("Invalid week parameter", 400);
    }
    weekNumber = parsed;
  }

  const overview = await getWeekOverview(courseId, weekNumber, {
    // Students see their own mastery; professors in professorView mode
    // don't — Phase 3 will add class aggregates.
    studentId: professorView ? undefined : userId,
    professorView,
  });

  if (!overview) {
    // No syllabus, not published, or requested week doesn't exist. The
    // client is expected to render the legacy v1 dashboard on 404.
    return apiError("No week overview available for this course", 404);
  }

  return NextResponse.json(overview);
}
