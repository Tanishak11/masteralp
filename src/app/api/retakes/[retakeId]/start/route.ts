import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ retakeId: string }> }
) {
  const session = await auth();
  if (!session?.user || session.user.role !== "STUDENT") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { retakeId } = await ctx.params;

  const retake = await db.retakeVersion.findUnique({
    where: { id: retakeId },
    include: {
      sourceAttempt: { select: { studentId: true } },
    },
  });

  if (!retake) {
    return NextResponse.json({ error: "Retake not found" }, { status: 404 });
  }

  if (retake.sourceAttempt.studentId !== session.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (
    retake.approvalStatus !== "APPROVED" &&
    retake.approvalStatus !== "AUTO_APPROVED"
  ) {
    return NextResponse.json(
      { error: "This retake is not approved or released yet" },
      { status: 400 }
    );
  }

  if (!retake.releasedAt) {
    return NextResponse.json(
      { error: "This retake has not been released yet" },
      { status: 400 }
    );
  }

  const inProgress = await db.assessmentAttempt.findFirst({
    where: {
      assessmentId: retake.assessmentId,
      studentId: session.user.id,
      attemptType: "RETAKE",
      parentAttemptId: retake.sourceAttemptId,
      status: "IN_PROGRESS",
    },
  });

  if (inProgress) {
    return NextResponse.json({ attempt: inProgress });
  }

  const attempt = await db.assessmentAttempt.create({
    data: {
      assessmentId: retake.assessmentId,
      studentId: session.user.id,
      attemptType: "RETAKE",
      parentAttemptId: retake.sourceAttemptId,
      status: "IN_PROGRESS",
    },
  });

  return NextResponse.json({ attempt }, { status: 201 });
}
