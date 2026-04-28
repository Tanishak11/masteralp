import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { runBootstrapForCourse } from "@/lib/agents/bootstrap/runner";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Phase 24 — POST /api/professor/courses/[courseId]/bootstrap
 *
 * Trigger the cold-start Bootstrap Council for a course. Only the
 * course's owning professor (or MASTERALP_STAFF) may call this. The
 * proposal is returned in the response and persisted as a
 * `BOOTSTRAP_PROPOSED` learning event for the review queue.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId, session } = authResult;
  const role = session.user.role;

  const { courseId } = await params;

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true },
  });
  if (!course) {
    return NextResponse.json({ error: "Course not found" }, { status: 404 });
  }
  if (course.professorId !== userId && role !== "MASTERALP_STAFF") {
    return NextResponse.json(
      { error: "Only the course's professor can bootstrap" },
      { status: 403 },
    );
  }

  try {
    const proposal = await runBootstrapForCourse({
      courseId,
      triggerUserId: userId,
    });
    return NextResponse.json(proposal);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.includes("requires a syllabus") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
