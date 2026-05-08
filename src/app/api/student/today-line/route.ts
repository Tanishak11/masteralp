import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { requireAuth, isErrorResponse, parseBody } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import { coachTodayAgent } from "@/lib/agents/definitions/council/coach-today";
import { getStudentTone } from "@/lib/services/emotional-tone";

/**
 * POST /api/student/today-line — Phase 17 P17/7.
 *
 * Coach-rewritten body for the TODAY card on /today. The client
 * (TodayActionCard) already received the planner output from
 * `/today-action`; it posts the relevant fields here so this route
 * can stay light — no second `getDirectorPlan` call, just the
 * council dispatch.
 *
 * Returns:
 *   { hasLine: false }
 *   { hasLine: true, line: string, courseId }
 */

const inputSchema = z.object({
  courseId: z.string().min(1),
  courseName: z.string().min(1),
  actionTitle: z.string().min(1),
  rawWhy: z.string().min(1),
  estimatedMinutes: z.number().int().positive(),
  confidencePct: z.number().int().min(0).max(100).nullable(),
});

export async function POST(req: Request) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const parsed = await parseBody(req, inputSchema);
  if (parsed instanceof NextResponse) return parsed;

  // Pillar 8 wire-up: read the student's tone preference and pass it
  // through. Default WARM matches the agent input-schema default.
  const tone = await getStudentTone(userId);

  try {
    const result = await councilCall({
      agent: coachTodayAgent,
      ctx: { studentId: userId, courseId: parsed.courseId },
      input: {
        actionTitle: parsed.actionTitle,
        rawWhy: parsed.rawWhy,
        estimatedMinutes: parsed.estimatedMinutes,
        confidencePct: parsed.confidencePct,
        courseName: parsed.courseName,
        tone,
      },
    });

    return NextResponse.json({
      hasLine: true,
      line: result.output.line,
      courseId: parsed.courseId,
    });
  } catch (err) {
    logger.warn("/today-line: coach agent failed", {
      userId,
      courseId: parsed.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ hasLine: false });
  }
}
