import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { assessmentId } = await params;

  const assessment = await db.assessment.findUnique({
    where: { id: assessmentId },
    include: {
      policy: true,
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

  if (!assessment) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ assessment });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ courseId: string; assessmentId: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "PROFESSOR") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
  const session = await auth();
  if (!session?.user || session.user.role !== "PROFESSOR") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { assessmentId } = await params;
  const body = await req.json();

  const assessment = await db.assessment.update({
    where: { id: assessmentId },
    data: {
      ...(body.title && { title: body.title }),
      ...(body.instructions !== undefined && { instructions: body.instructions }),
      ...(body.timeLimit !== undefined && { timeLimit: body.timeLimit }),
      ...(body.status && { status: body.status }),
      ...(body.status === "PUBLISHED" && { publishedAt: new Date() }),
    },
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

  return NextResponse.json({ assessment });
}
