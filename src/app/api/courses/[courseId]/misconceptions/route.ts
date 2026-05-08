import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import {
  getCourseAccess,
  isStaffRole,
  type CourseAccessUser,
} from "@/lib/permissions/course-access";
import { getMisconceptionHeatmap } from "@/lib/services/misconception-heatmap";

/**
 * GET /api/courses/[courseId]/misconceptions
 *
 * Returns the (concept × student) confident-wrong heatmap for a course.
 * Staff-side only — students cannot read other students' error data.
 *
 * Query: `?topConcepts=25` (5–50, default 25).
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const auth = await requireAuth(
    "PROFESSOR",
    "TEACHING_ASSISTANT",
    "UNIVERSITY_ADMIN",
    "MASTERALP_STAFF",
  );
  if (isErrorResponse(auth)) return auth;

  const { courseId } = await params;
  const user = auth.session.user as unknown as CourseAccessUser;
  const access = await getCourseAccess(courseId, user);
  if (!access.ok) return access.response;
  if (!isStaffRole(access.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(req.url);
  const topRaw = url.searchParams.get("topConcepts");
  const topConcepts = topRaw ? Number.parseInt(topRaw, 10) : undefined;

  const heatmap = await getMisconceptionHeatmap(courseId, {
    topConcepts: Number.isFinite(topConcepts) ? topConcepts : undefined,
  });

  return NextResponse.json(heatmap);
}
