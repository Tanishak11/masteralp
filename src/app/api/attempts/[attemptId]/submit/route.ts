import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  gradeAttempt,
  enrichAttemptAfterGrading,
} from "@/lib/services/scoring";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ attemptId: string }> }
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { attemptId } = await params;
  const { responses } = await req.json();

  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId, studentId: userId },
    include: { assessment: { include: { questions: true } } },
  });

  if (!attempt || attempt.status !== "IN_PROGRESS") {
    return NextResponse.json(
      { error: "Invalid attempt" },
      { status: 400 }
    );
  }

  for (const resp of responses) {
    await db.attemptResponse.upsert({
      where: {
        attemptId_questionId: {
          attemptId,
          questionId: resp.questionId,
        },
      },
      update: {
        answer: resp.answer,
        confidence: resp.confidence || null,
        timeSpent: resp.timeSpent || null,
      },
      create: {
        attemptId,
        questionId: resp.questionId,
        answer: resp.answer,
        confidence: resp.confidence || null,
        timeSpent: resp.timeSpent || null,
      },
    });
  }

  await db.assessmentAttempt.update({
    where: { id: attemptId },
    data: {
      status: "SUBMITTED",
      submittedAt: new Date(),
      duration: Math.floor(
        (Date.now() - new Date(attempt.startedAt).getTime()) / 1000
      ),
    },
  });

  // Synchronous: deterministic grading. Fast (~1s).
  // This sets totalScore / maxPossible / percentage / status=GRADED.
  const grade = await gradeAttempt(attemptId);

  // Fire-and-forget: AI-heavy enrichment (diagnostic, remediation, study
  // plan regeneration). Previously this was awaited, which is what made
  // the submit endpoint take 2.6 minutes. The student now gets an instant
  // response with their grade; the enrichment finishes in the background
  // and shows up the next time the study plan / diagnostic page is opened.
  enrichAttemptAfterGrading(attemptId).catch((err) => {
    logger.error("Background enrichment after submit failed", {
      attemptId,
      error: err instanceof Error ? err.message : String(err),
    });
  });

  // Re-fetch the attempt with its now-graded fields so the client can
  // immediately render the score.
  const gradedAttempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId },
    select: {
      id: true,
      status: true,
      totalScore: true,
      maxPossible: true,
      percentage: true,
      submittedAt: true,
      duration: true,
    },
  });

  return NextResponse.json({
    attempt: gradedAttempt,
    grade,
    enrichmentStatus: "PENDING",
  });
}
