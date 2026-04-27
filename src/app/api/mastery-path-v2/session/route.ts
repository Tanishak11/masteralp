import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isV2Enabled } from "@/lib/feature-flags";
import { startSession } from "@/lib/services/session-engine";
import { getPathPlan } from "@/lib/agents/path-planner-runner";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    topicName: z.string().min(1).max(200).optional(),
    missionId: z.string().optional(),
  })
  .optional();

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!(await isV2Enabled(session.user.id))) {
    return NextResponse.json({ error: "v2 not enabled" }, { status: 403 });
  }

  const enrollment = await db.enrollment.findFirst({
    where: { studentId: session.user.id },
    orderBy: { enrolledAt: "desc" },
    select: { courseId: true, course: { select: { universityId: true } } },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "not enrolled in any course" }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body", issues: parsed.error.issues }, { status: 400 });
  }

  let topicName = parsed.data?.topicName;
  const missionId = parsed.data?.missionId;

  // If topic not provided, ask Path Planner what's next.
  if (!topicName) {
    try {
      const plan = await getPathPlan({
        studentId: session.user.id,
        courseId: enrollment.courseId,
        universityId: enrollment.course.universityId,
      });
      topicName = plan.payload.bestNextAction.title;
    } catch (err) {
      logger.error("v2 session: planner failed", {
        userId: session.user.id,
        error: err instanceof Error ? err.message : String(err),
      });
      return NextResponse.json(
        { error: "Atlas couldn't pick a topic right now. Try again in a moment." },
        { status: 503 },
      );
    }
  }

  if (!topicName) {
    return NextResponse.json({ error: "no topic available" }, { status: 400 });
  }

  try {
    const state = await startSession(
      session.user.id,
      enrollment.courseId,
      topicName,
      missionId,
    );
    return NextResponse.json({ sessionId: state.id });
  } catch (err) {
    logger.error("v2 session: startSession failed", {
      userId: session.user.id,
      topicName,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to start session" },
      { status: 500 },
    );
  }
}
