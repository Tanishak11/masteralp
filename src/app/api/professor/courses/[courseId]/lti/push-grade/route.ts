/**
 * Phase 17 — Manual AGS grade push trigger.
 *
 * Body: `{ studentId, score, maxScore, comment? }`. Validates that
 * the course is LTI-linked, then defers to `pushAlpScoreForStudent`.
 *
 * Used by /ops to validate the AGS path against a pilot LMS without
 * needing to wait for a BKT update to fire it inline. Auto-firing
 * from the BKT path (in `mastery.ts`) is the production path.
 */

import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { pushAlpScoreForStudent } from "@/lib/integrations/lti/grades";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  studentId: z.string(),
  score: z.number().min(0),
  maxScore: z.number().positive(),
  comment: z.string().optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { courseId } = await params;

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid body", details: parsed.error.issues },
      { status: 400 },
    );
  }

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { id: true, professorId: true },
  });
  if (!course) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (
    course.professorId !== session.user.id &&
    session.user.role !== "MASTERALP_STAFF"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const result = await pushAlpScoreForStudent({
    studentId: parsed.data.studentId,
    courseId,
    score: parsed.data.score,
    maxScore: parsed.data.maxScore,
    comment: parsed.data.comment,
  });

  return NextResponse.json({ result });
}
