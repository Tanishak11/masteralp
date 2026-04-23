import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";

// ───────────────────────────────────────────────────────────────────────────
//  DELETE /api/courses/[courseId]/roster/[entryId]
//
//  Hard-delete one roster entry. Does NOT cascade to existing enrollments —
//  removing an ID from the roster post-hoc must not silently kick a student
//  out of the course.
//
//  Auth: course professor only.
// ───────────────────────────────────────────────────────────────────────────
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; entryId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { courseId, entryId } = await params;

  const owns = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!owns) return apiError("Course not found", 404);

  // Tie deletion to the courseId so a malicious entryId from another course
  // can't be deleted by passing this course's id in the URL.
  const entry = await db.courseRosterEntry.findFirst({
    where: { id: entryId, courseId },
    select: { id: true },
  });
  if (!entry) return apiError("Roster entry not found", 404);

  await db.courseRosterEntry.delete({ where: { id: entryId } });

  return NextResponse.json({ deleted: true });
}
