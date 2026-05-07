import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { buildStudyGuide } from "@/lib/services/tutor/build-study-guide";

/**
 * POST /api/student/tutor/[courseId]/guide
 *
 * Tutor-tab Guide mode generator. Returns a longer-form study guide for
 * a concept, structured for exam prep — definition, intuition, deep-dive
 * sections, common pitfalls, and a self-check.
 *
 * The synthesis lives in `buildStudyGuide()` so the master tutor's
 * `create_study_guide` tool can reuse it without an HTTP hop.
 *
 * Body: { conceptId: string }
 * Returns: { conceptName, title, summary, sections[], pitfalls[], selfCheck[], citations[] }
 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ courseId: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { courseId } = await ctx.params;
  const body = (await request.json().catch(() => null)) as
    | { conceptId?: string }
    | null;
  if (!body?.conceptId) {
    return NextResponse.json(
      { error: "conceptId is required" },
      { status: 400 },
    );
  }

  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId, studentId: session.user.id },
    },
    select: { courseId: true },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "Not enrolled" }, { status: 403 });
  }

  const result = await buildStudyGuide({
    studentId: session.user.id,
    courseId,
    conceptId: body.conceptId,
  });

  if (!result.ok) {
    if (result.reason === "concept_not_found") {
      return NextResponse.json(
        { error: "Concept not found in course" },
        { status: 404 },
      );
    }
    return NextResponse.json(
      { error: "Generation failed; try again." },
      { status: 502 },
    );
  }

  // Drop the conceptId on the wire — the existing UI never read it, and
  // keeping the response shape verbatim avoids a client-side change.
  const { conceptId: _unused, ...payload } = result.payload;
  return NextResponse.json(payload);
}
