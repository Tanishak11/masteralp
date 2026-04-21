import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { requireAuth, isErrorResponse } from "@/lib/api-utils";

// PATCH /api/attempts/[attemptId]/responses/[responseId]/grade
//
// Professor sets the final awardedPoints on a response. Called from the
// per-attempt grading UI for handwritten-photo answers:
//   • "Approve AI score" → body { approveAi: true }
//     copies aiScore → awardedPoints, manualOverride stays false
//   • "Override"         → body { overridePoints: N }
//     sets awardedPoints=N, manualOverride=true, overridePoints=N
//
// After any grade edit, recompute the attempt's totalScore & percentage
// from the sum of awardedPoints so the gradebook stays in sync.

interface GradeRequest {
  approveAi?: boolean;
  overridePoints?: number;
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ attemptId: string; responseId: string }> }
) {
  const authResult = await requireAuth("PROFESSOR");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { attemptId, responseId } = await params;

  let body: GradeRequest;
  try {
    body = (await req.json()) as GradeRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Verify the response belongs to an attempt in a course this professor owns.
  const resp = await db.attemptResponse.findFirst({
    where: {
      id: responseId,
      attemptId,
      attempt: {
        assessment: { course: { professorId: userId } },
      },
    },
    include: {
      question: { select: { points: true } },
    },
  });
  if (!resp) {
    return NextResponse.json(
      { error: "Response not found or not owned" },
      { status: 404 }
    );
  }

  let awardedPoints: number;
  let manualOverride: boolean;
  let overridePoints: number | null = null;

  if (body.approveAi) {
    if (resp.aiScore == null) {
      return NextResponse.json(
        { error: "No AI score to approve" },
        { status: 400 }
      );
    }
    awardedPoints = resp.aiScore;
    manualOverride = false;
  } else if (typeof body.overridePoints === "number") {
    const clamped = Math.max(
      0,
      Math.min(resp.question.points, Math.round(body.overridePoints))
    );
    awardedPoints = clamped;
    overridePoints = clamped;
    manualOverride = true;
  } else {
    return NextResponse.json(
      { error: "Provide either approveAi:true or overridePoints:<number>" },
      { status: 400 }
    );
  }

  await db.attemptResponse.update({
    where: { id: responseId },
    data: {
      awardedPoints,
      manualOverride,
      overridePoints,
      overrideBy: manualOverride ? userId : null,
    },
  });

  // Recompute attempt totals.
  const allResponses = await db.attemptResponse.findMany({
    where: { attemptId },
    select: {
      awardedPoints: true,
      question: { select: { points: true } },
    },
  });
  const totalScore = allResponses.reduce((s, r) => s + (r.awardedPoints ?? 0), 0);
  const maxPossible = allResponses.reduce((s, r) => s + (r.question.points ?? 0), 0);
  const percentage = maxPossible > 0 ? (totalScore / maxPossible) * 100 : 0;

  await db.assessmentAttempt.update({
    where: { id: attemptId },
    data: { totalScore, maxPossible, percentage },
  });

  logger.info("Professor graded response", {
    responseId,
    awardedPoints,
    manualOverride,
  });

  return NextResponse.json({ ok: true, awardedPoints, manualOverride });
}
