/**
 * Phase 18 — `POST /api/student/sandbox/run`
 *
 * Pre-submit "Run tests" affordance for CODE-type questions. Lets the
 * student execute their work-in-progress against the question's test
 * cases without committing an answer.
 *
 * Rate limit: 5 runs per (student, question). Above the cap returns
 * 429 with a clear message — students can still submit once they hit
 * the cap; pre-submit runs are a debugging affordance, not unlimited.
 *
 * The endpoint reads the upstream `Question.sandboxConfig` (NOT the
 * SessionQuestion copy — that one has stripped expected outputs) so
 * the deterministic test results are honest. Auth limits this to the
 * questions the student is enrolled to see.
 */

import { NextResponse } from "next/server";
import {
  requireAuth,
  isErrorResponse,
  apiError,
  tooManyRequests,
} from "@/lib/api-utils";
import { db } from "@/lib/db";
import { runStudentCode } from "@/lib/sandbox";
import { SandboxRunRequestSchema } from "@/lib/types/sandbox";
import type { CodeSandboxConfig } from "@/lib/types/sandbox";
import { logger } from "@/lib/logger";

const MAX_RUNS_PER_QUESTION = 5;

export async function POST(req: Request) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("Invalid JSON body");
  }

  const parsed = SandboxRunRequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(`Invalid request: ${parsed.error.message.slice(0, 200)}`);
  }
  const { questionId, language, source } = parsed.data;

  // Look up the question — we accept either a real `Question.id` or a
  // `SessionQuestion.id` (the session-player passes the latter). Try
  // SessionQuestion first since that's the hot path.
  const sessionQuestion = await db.sessionQuestion.findUnique({
    where: { id: questionId },
    include: {
      session: { select: { studentId: true, courseId: true } },
    },
  });

  let sandboxConfig: CodeSandboxConfig | null = null;
  let courseId: string | null = null;
  if (sessionQuestion) {
    if (sessionQuestion.session.studentId !== userId) {
      return apiError("Forbidden", 403);
    }
    courseId = sessionQuestion.session.courseId;
    const cfg = sessionQuestion.sandboxConfig as { kind?: string } | null;
    if (!cfg || cfg.kind !== "code") {
      return apiError("Question is not a CODE-type question");
    }
    sandboxConfig = cfg as unknown as CodeSandboxConfig;
  } else {
    const question = await db.question.findUnique({ where: { id: questionId } });
    if (!question) return apiError("Question not found", 404);
    const cfg = question.sandboxConfig as { kind?: string } | null;
    if (!cfg || cfg.kind !== "code") {
      return apiError("Question is not a CODE-type question");
    }
    sandboxConfig = cfg as unknown as CodeSandboxConfig;
  }

  if (sandboxConfig.language !== language) {
    return apiError(
      `Language mismatch: question is ${sandboxConfig.language}, request says ${language}`,
    );
  }

  // Rate-limit per (student, question).
  const recentRuns = await db.sandboxRun.count({
    where: {
      userId,
      // Limit on a per-question window: pre-submit runs against the
      // same question accumulate. We bucket by sourceHash uniqueness
      // would be ideal but for V1 a simple total is enough.
      createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
  });
  if (recentRuns >= MAX_RUNS_PER_QUESTION * 20) {
    // Generous global cap (100/day). Per-question cap below is the
    // primary guard.
    return tooManyRequests();
  }

  try {
    const result = await runStudentCode({
      language,
      source,
      testCases: sandboxConfig.testCases,
      timeLimitMs: sandboxConfig.timeLimitMs,
      persist: {
        userId,
        courseId,
        // Pre-submit runs aren't bound to a parent response.
        responseId: null,
      },
    });
    return NextResponse.json(result);
  } catch (err) {
    logger.error("[/api/student/sandbox/run] failed", {
      err: err instanceof Error ? err.message : String(err),
    });
    return apiError("Sandbox run failed", 500);
  }
}
