import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { generateMockExamPaper } from "@/lib/services/mock-exam-generator";

/**
 * POST /api/student/exam-runways/[examKeyDateId]/generate-mock
 * — Phase 20 (Pillar 6) P20/3.
 *
 * Generates (or reuses) a `MockExamPaper` for the given exam runway.
 * Slow on first call (~12-15s of parallel question generation across
 * 4 concepts); subsequent calls return the existing uncompleted paper
 * without re-spending LLM calls.
 *
 * Status codes:
 *   200  { ok: true, paperId, questionCount, timeLimitMinutes, reused }
 *   403  { ok: false, reason: "not_enrolled" }
 *   404  { ok: false, reason: "not_found" }
 *   410  { ok: false, reason: "expired" }
 *   422  { ok: false, reason: "no_concepts" }
 *   500  { ok: false, reason: "generation_failed" }
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ examKeyDateId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { examKeyDateId } = await params;
  const result = await generateMockExamPaper(userId, examKeyDateId);

  if (!result.ok) {
    const status =
      result.reason === "not_enrolled"
        ? 403
        : result.reason === "expired"
          ? 410
          : result.reason === "no_concepts"
            ? 422
            : result.reason === "generation_failed"
              ? 500
              : 404;
    return NextResponse.json(
      { ok: false, reason: result.reason },
      { status },
    );
  }

  return NextResponse.json({
    ok: true,
    paperId: result.paperId,
    questionCount: result.questionCount,
    timeLimitMinutes: result.timeLimitMinutes,
    reused: result.reused,
  });
}
