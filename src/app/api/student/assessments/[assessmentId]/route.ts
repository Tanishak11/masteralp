import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ assessmentId: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { assessmentId } = await params;

  const assessment = await db.assessment.findUnique({
    where: { id: assessmentId, status: "PUBLISHED" },
    include: {
      course: { select: { title: true, code: true } },
      policy: {
        select: {
          retakesEnabled: true,
          remediationRequired: true,
          retakeEligibilityThreshold: true,
        },
      },
      _count: { select: { questions: true } },
    },
  });

  if (!assessment) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const attempts = await db.assessmentAttempt.findMany({
    where: {
      assessmentId,
      studentId: session.user.id,
    },
    select: {
      id: true,
      status: true,
      percentage: true,
      totalScore: true,
      maxPossible: true,
      submittedAt: true,
      attemptType: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ assessment, attempts });
}
