import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, parseBody, apiError, notFound } from "@/lib/api-utils";

const bodySchema = z.object({
  headline: z.string().min(3).max(200),
  rationale: z.string().min(3).max(800),
  conceptIds: z.array(z.string().min(1)).optional(),
  estimatedMinutes: z.number().int().positive().max(180).optional(),
  weekDay: z.string().max(20).optional(),
});

/**
 * POST /api/professor/courses/[courseId]/interventions — schedules a
 * Class Brain suggestion as a real Intervention row that the affected
 * cohort sees in their inbox. Best-effort student-set: Atlas's cohort
 * snapshot identifies which students need the intervention, so the
 * professor's accept-as-is flow distributes to all students currently
 * enrolled in the course (the "everyone gets the heads up" pattern).
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const sessionResult = await requireAuth("PROFESSOR", "MASTERALP_STAFF");
  if (isErrorResponse(sessionResult)) return sessionResult;

  const session = await auth();
  if (!session?.user?.id) return apiError("Unauthorized", 401);

  const { courseId } = await params;
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true },
  });
  if (!course) return notFound("Course not found");
  if (
    course.professorId !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    return notFound("Course not found");
  }

  const parsed = await parseBody(req, bodySchema);
  if (parsed instanceof NextResponse) return parsed;

  const enrollments = await db.enrollment.findMany({
    where: { courseId, status: "APPROVED" },
    select: { studentId: true },
  });
  if (enrollments.length === 0) {
    return NextResponse.json({ ok: true, created: 0 });
  }

  const conceptId = parsed.conceptIds?.[0] ?? null;
  const created = await db.intervention.createMany({
    data: enrollments.map((e) => ({
      teacherId: session.user.id,
      studentId: e.studentId,
      courseId,
      type: "GENERAL_MESSAGE",
      title: parsed.headline,
      message: parsed.rationale,
      status: "ACTIVE",
      conceptId,
    })),
  });

  return NextResponse.json({ ok: true, created: created.count });
}
