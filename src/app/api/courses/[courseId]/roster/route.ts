import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { rosterUploadSchema } from "@/lib/validations";
import { EnrollmentStatus } from "@/generated/prisma/enums";
import { logger } from "@/lib/logger";

// ───────────────────────────────────────────────────────────────────────────
//  GET /api/courses/[courseId]/roster
//
//  Returns the approved-student-ID roster for this course. The mere presence
//  of any rows here makes the course "gated" — joining requires a matching
//  studentId. Empty roster = wide-open join (current default behavior).
//
//  Auth: course professor only.
// ───────────────────────────────────────────────────────────────────────────
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { courseId } = await params;

  const owns = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!owns) return apiError("Course not found", 404);

  const entries = await db.courseRosterEntry.findMany({
    where: { courseId },
    orderBy: { createdAt: "desc" },
    select: { id: true, studentId: true, createdAt: true },
  });

  return NextResponse.json({
    entries,
    totalCount: entries.length,
    isGated: entries.length > 0,
  });
}

// ───────────────────────────────────────────────────────────────────────────
//  POST /api/courses/[courseId]/roster
//
//  Bulk-add approved student IDs. Body: { studentIds: string[] }.
//  Normalizes (trim + uppercase) and skipDuplicates.
//
//  Side effect: any existing PENDING_REVIEW enrollments whose User.studentId
//  matches a newly-added roster ID get auto-approved. Saves the professor
//  from manually clicking Approve on requests they were going to approve
//  anyway by virtue of uploading the ID.
// ───────────────────────────────────────────────────────────────────────────
export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> }
) {
  const auth = await requireAuth("PROFESSOR");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { courseId } = await params;

  const owns = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!owns) return apiError("Course not found", 404);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("Invalid JSON body", 400);
  }

  const parsed = rosterUploadSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid body", 400);
  }

  // Normalize, dedupe, drop empties.
  const normalized = Array.from(
    new Set(
      parsed.data.studentIds
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.length > 0),
    ),
  );

  if (normalized.length === 0) {
    return apiError("No valid student IDs after normalization", 400);
  }

  const created = await db.courseRosterEntry.createMany({
    data: normalized.map((studentId) => ({
      courseId,
      studentId,
      addedById: userId,
    })),
    skipDuplicates: true,
  });

  // Auto-approve any pending-review enrollments whose User.studentId matches
  // a roster ID we just added. Single UPDATE; cheap.
  const matchingUsers = await db.user.findMany({
    where: { studentId: { in: normalized } },
    select: { id: true },
  });
  let autoApproved = 0;
  if (matchingUsers.length > 0) {
    const result = await db.enrollment.updateMany({
      where: {
        courseId,
        studentId: { in: matchingUsers.map((u) => u.id) },
        status: EnrollmentStatus.PENDING_REVIEW,
      },
      data: { status: EnrollmentStatus.APPROVED },
    });
    autoApproved = result.count;
  }

  logger.info("Roster entries added", {
    courseId,
    addedById: userId,
    requested: normalized.length,
    inserted: created.count,
    autoApproved,
  });

  return NextResponse.json({
    added: created.count,
    skipped: normalized.length - created.count,
    autoApproved,
  });
}
