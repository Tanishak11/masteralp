import { db } from "@/lib/db";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET() {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const retakeVersions = await db.retakeVersion.findMany({
    where: {
      approvalStatus: "PENDING_REVIEW",
      assessment: { course: { professorId: userId } },
      createdAt: { gte: oneWeekAgo },
    },
    select: {
      id: true,
      createdAt: true,
      sourceAttempt: {
        select: {
          student: { select: { name: true } },
        },
      },
      assessment: {
        select: {
          title: true,
          courseId: true,
          course: { select: { code: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const notifications = retakeVersions.map((r) => ({
    id: r.id,
    type: "retake_request",
    title: "Retake request",
    body: `${r.sourceAttempt.student.name} requested a retake for ${r.assessment.title}`,
    href: "/professor/retakes",
    createdAt: r.createdAt.toISOString(),
    read: false,
  }));

  return NextResponse.json({ notifications });
}

export async function PATCH() {
  return NextResponse.json({ acknowledged: true });
}
