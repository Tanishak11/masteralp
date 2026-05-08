/**
 * Phase 14 — student answers a pulse modal during a live lecture.
 *
 * Body: `{ rating: 1..5, conceptId?: string }`. The rating is recorded
 * + the orchestrator's pulse summary is updated, which may in turn
 * fire a whisper card on the prof's screen.
 */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  requireAuth,
  isErrorResponse,
  apiError,
  forbidden,
  notFound,
} from "@/lib/api-utils";
import {
  getActiveSessionForCourse,
  recordPulse,
} from "@/lib/services/lecture/orchestrator";
import { PulseAnswerRequestSchema } from "@/lib/types/lecture";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const authResult = await requireAuth("STUDENT");
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { courseId } = await params;

  const enrollment = await db.enrollment.findFirst({
    where: { courseId, studentId: userId, status: "APPROVED" },
    select: { id: true },
  });
  if (!enrollment) return forbidden("Not enrolled in this course");

  const session = await getActiveSessionForCourse(courseId);
  if (!session) return notFound("No active lecture session");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("Invalid JSON body");
  }
  const parsed = PulseAnswerRequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(`Invalid request: ${parsed.error.message.slice(0, 200)}`);
  }

  await recordPulse({
    sessionId: session.id,
    studentId: userId,
    rating: parsed.data.rating,
    conceptId: parsed.data.conceptId ?? null,
  });

  return NextResponse.json({ ok: true });
}
