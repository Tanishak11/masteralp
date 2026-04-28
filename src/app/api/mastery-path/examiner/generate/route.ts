import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { apiError, isErrorResponse, requireAuth } from "@/lib/api-utils";
import { generateAndVerify } from "@/lib/services/examiner";

const bodySchema = z.object({
  courseId: z.string().min(1),
  conceptId: z.string().min(1),
  targetDifficulty: z.number().nullable().optional(),
  misconception: z
    .object({
      label: z.string().max(160),
      description: z.string().max(560),
    })
    .nullable()
    .optional(),
  preferredAnalogy: z.string().max(80).nullable().optional(),
});

/**
 * POST /api/mastery-path/examiner/generate
 *
 * Dev/staff endpoint that exercises the Examiner+Critic generation
 * loop without going through the session engine. Useful for:
 *   - Smoke testing the council pipeline
 *   - Pre-warming a question bank for a thin-corpus course
 *
 * Returns the generated question + Critic verdict + approval flag.
 * Approved questions are NOT yet auto-saved to the bank — that's a
 * Phase 7b follow-up that requires bank-table writes.
 */
export async function POST(req: Request) {
  const auth = await requireAuth();
  if (isErrorResponse(auth)) return auth;

  const body: unknown = await req.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return apiError("invalid body");

  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: {
        courseId: parsed.data.courseId,
        studentId: auth.userId,
      },
    },
    select: {
      courseId: true,
      course: { select: { universityId: true } },
    },
  });
  if (!enrollment) return apiError("Not enrolled in this course", 404);

  // Look up the concept name for richer Critic verification.
  const concept = await db.concept.findFirst({
    where: { id: parsed.data.conceptId, courseId: enrollment.courseId },
    select: { name: true },
  });
  if (!concept) return apiError("Concept not found in this course", 404);

  try {
    const result = await generateAndVerify({
      studentId: auth.userId,
      courseId: enrollment.courseId,
      universityId: enrollment.course.universityId,
      conceptId: parsed.data.conceptId,
      conceptName: concept.name,
      targetDifficulty: parsed.data.targetDifficulty ?? null,
      misconception: parsed.data.misconception ?? null,
      preferredAnalogy: parsed.data.preferredAnalogy ?? null,
    });
    if (!result) return apiError("Examiner failed to generate", 503);
    return NextResponse.json(result);
  } catch (err) {
    logger.error("Examiner POST failed", {
      userId: auth.userId,
      courseId: enrollment.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return apiError("Examiner failed — please retry", 503);
  }
}
