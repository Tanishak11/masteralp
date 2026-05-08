import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * UX Wave 2 — "Generate a question for me" CTA on the concept popover.
 *
 * V1: validates ownership and returns a deep-link to the today page so
 * the planner picks the next action. The Examiner-on-demand wiring
 * (which would synchronously generate one question and queue it into
 * a fresh session) is a larger workstream; this stub keeps the CTA
 * functional + auditable while we land the broader path-page UX.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ conceptId: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { conceptId } = await params;
  const body = (await req.json().catch(() => null)) as { courseId?: string } | null;
  const parsed = z.object({ courseId: z.string().min(1) }).safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "courseId required" }, { status: 422 });
  }
  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: {
        courseId: parsed.data.courseId,
        studentId: session.user.id,
      },
    },
    select: { courseId: true },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "not enrolled" }, { status: 404 });
  }
  const concept = await db.concept.findUnique({
    where: { id: conceptId },
    select: { id: true, courseId: true },
  });
  if (!concept || concept.courseId !== parsed.data.courseId) {
    return NextResponse.json({ error: "concept not found" }, { status: 404 });
  }

  return NextResponse.json({
    accepted: true,
    sessionUrl: `/student/courses/${parsed.data.courseId}/mastery-path/today?concept=${concept.id}`,
  });
}
