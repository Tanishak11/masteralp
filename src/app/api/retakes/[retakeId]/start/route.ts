import { NextResponse } from "next/server";
import { db } from "@/lib/db";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(
  _req: Request,
  ctx: { params: Promise<{ retakeId: string }> }
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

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

  if (retake.sourceAttempt.studentId !== userId) {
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
      studentId: userId,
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
      studentId: userId,
      attemptType: "RETAKE",
      parentAttemptId: retake.sourceAttemptId,
      status: "IN_PROGRESS",
    },
  });

  return NextResponse.json({ attempt }, { status: 201 });
}
