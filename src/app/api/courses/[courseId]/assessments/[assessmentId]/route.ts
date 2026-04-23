import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, isErrorResponse, apiError } from "@/lib/api-utils";
import { APPROVED_ONLY } from "@/lib/enrollment-filters";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId, assessmentId } = await params;

  const isOwner = await db.course.findFirst({
    where: { id: courseId, professorId: userId },
    select: { id: true },
  });
  if (!isOwner) {
    // Filter to APPROVED — pending/denied enrollments must NOT see exam content.
    const enrollment = await db.enrollment.findFirst({
      where: { courseId, studentId: userId!, ...APPROVED_ONLY },
    });
    if (!enrollment) {
      return apiError("Course not found", 404);
    }
  }

  const assessment = await db.assessment.findUnique({
    where: { id: assessmentId },
    include: {
      policy: true,
      generationConfig: true,
      questions: {
        include: {
          topics: { include: { topic: true } },
          concepts: { include: { concept: true } },
          chapters: { include: { chapter: true } },
          objectives: { include: { learningObjective: true } },
        },
        orderBy: { sortOrder: "asc" },
      },
      _count: { select: { attempts: true } },
    },
  });

  if (!assessment || assessment.courseId !== courseId) {
    return apiError("Not found", 404);
  }

  return NextResponse.json({ assessment });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;

  const { courseId, assessmentId } = await params;

  const assessment = await db.assessment.findUnique({
    where: { id: assessmentId },
    select: { courseId: true },
  });

  if (!assessment || assessment.courseId !== courseId) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await db.$transaction(async (tx) => {
    const attemptIds = (
      await tx.assessmentAttempt.findMany({
        where: { assessmentId },
        select: { id: true },
      })
    ).map((a) => a.id);

    if (attemptIds.length > 0) {
      await tx.gradeRecoveryRecord.deleteMany({ where: { attemptId: { in: attemptIds } } });
      await tx.retakeVersion.deleteMany({ where: { sourceAttemptId: { in: attemptIds } } });
      await tx.remediationPlan.deleteMany({ where: { attemptId: { in: attemptIds } } });
      await tx.diagnosticProfile.deleteMany({ where: { attemptId: { in: attemptIds } } });
      await tx.attemptResponse.deleteMany({ where: { attemptId: { in: attemptIds } } });
      await tx.assessmentAttempt.deleteMany({ where: { assessmentId } });
    }

    await tx.assessment.delete({ where: { id: assessmentId } });
  });

  return NextResponse.json({ success: true });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId, assessmentId } = await params;

  const assessment = await db.assessment.findFirst({
    where: { id: assessmentId, courseId, course: { professorId: userId } },
  });

  if (!assessment) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const body = await req.json();
  const allowed: Record<string, unknown> = {};

  if (typeof body.title === "string" && body.title.trim()) allowed.title = body.title.trim();
  if (typeof body.instructions === "string") allowed.instructions = body.instructions || null;
  if (typeof body.timeLimit === "number") allowed.timeLimit = body.timeLimit > 0 ? body.timeLimit : null;
  if (typeof body.closesAt === "string") allowed.closesAt = new Date(body.closesAt);
  if (body.closesAt === null) allowed.closesAt = null;
  if (typeof body.status === "string" && ["DRAFT", "PUBLISHED", "CLOSED", "ARCHIVED"].includes(body.status)) {
    allowed.status = body.status;
    if (body.status === "PUBLISHED" && !assessment.publishedAt) {
      allowed.publishedAt = new Date();
    }
  }

  const updated = await db.assessment.update({
    where: { id: assessmentId },
    data: allowed,
    include: { policy: true },
  });

  if (body.status === "PUBLISHED") {
    const totalPoints = await db.question.aggregate({
      where: { assessmentId },
      _sum: { points: true },
    });
    await db.assessment.update({
      where: { id: assessmentId },
      data: { totalPoints: totalPoints._sum.points || 0 },
    });
  }

  return NextResponse.json({ assessment: updated });
}
