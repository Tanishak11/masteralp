import { NextResponse, after } from "next/server";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  gradeAttempt,
  enrichAttemptSync,
  enrichAttemptAsync,
} from "@/lib/services/scoring";
import { gradeHandwrittenResponses } from "@/lib/services/ai-grading-vision";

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

  // ── Synchronous grading ──
  // Deterministic, fast (~1s). Sets totalScore / maxPossible /
  // percentage / status=GRADED.
  const grade = await gradeAttempt(attemptId);

  // ── Synchronous enrichment (FAST DB ops only) ──
  //
  // This MUST run inline, not fire-and-forget, because on Vercel the
  // serverless invocation is killed the moment the response is flushed —
  // any unawaited promise dies with it. Previously this was a
  // fire-and-forget call, which is why assessment results were NOT
  // flowing into the study plan on production.
  //
  // enrichAttemptSync runs:
  //   • generateDiagnosticProfile (includes updateAllMasteryForAttempt)
  //   • generateRemediationPlan
  //   • markStudyPlansStaleForStudent
  //
  // Total: ~1-3 seconds. This is what guarantees the student's mastery
  // model reflects the attempt BEFORE they open the study plan.
  try {
    await enrichAttemptSync(attemptId);
  } catch (err) {
    logger.error("enrichAttemptSync failed", {
      attemptId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // ── Async study plan regeneration (slow LLM work) ──
  //
  // Next.js `after()` is the official way to run code after the
  // response is sent while keeping the invocation alive on Vercel via
  // waitUntil. Without this, generateStudyPlan (which makes multiple
  // OpenAI calls) would not survive the serverless termination.
  after(async () => {
    // Vision grading of handwritten-answer photos. Runs before enrichment
    // so the study-plan regeneration sees the AI scores when it computes
    // diagnostics. Each response is graded independently — one failure
    // doesn't block the others.
    try {
      await gradeHandwrittenResponses(attemptId);
    } catch (err) {
      logger.error("gradeHandwrittenResponses failed", {
        attemptId,
        error: err instanceof Error ? err.message : String(err),
      });
    }

    try {
      await enrichAttemptAsync(attemptId);
    } catch (err) {
      logger.error("enrichAttemptAsync failed", {
        attemptId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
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
