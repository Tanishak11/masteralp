import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isV2Enabled } from "@/lib/feature-flags";
import { logger } from "@/lib/logger";
import { writeMemory } from "@/lib/agents/memory/writer";
import { startSession } from "@/lib/services/session-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  action: z.enum(["start", "easier", "harder", "skip"]),
  /// Display name of the concept; needed by startSession + carries through to
  /// the BEHAVIOR memory body so it reads naturally to the agent.
  conceptName: z.string().min(1).max(200),
});

/// Free-text BEHAVIOR memory the planner reads on subsequent runs. Mirrors how
/// the agent itself would phrase a behavior signal, so the planner can react
/// without special-case logic.
const PHRASING: Record<"easier" | "harder" | "skip", (name: string) => string> = {
  easier: (n) =>
    `Student requested an easier path for "${n}". Prefer scaffolded review and shorter sessions.`,
  harder: (n) =>
    `Student requested a harder path for "${n}". Prefer practice problems and stretch goals.`,
  skip: (n) =>
    `Student asked to skip "${n}" for now. Avoid recommending it on the next plan unless prereqs change.`,
};

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!(await isV2Enabled(session.user.id))) {
    return NextResponse.json({ error: "v2 not enabled" }, { status: 403 });
  }

  const { id: conceptId } = await ctx.params;
  if (!conceptId) {
    return NextResponse.json({ error: "missing concept id" }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid body", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  const { action, conceptName } = parsed.data;

  const enrollment = await db.enrollment.findFirst({
    where: { studentId: session.user.id },
    orderBy: { enrolledAt: "desc" },
    select: { courseId: true },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "not enrolled" }, { status: 400 });
  }

  if (action === "start") {
    try {
      const state = await startSession(
        session.user.id,
        enrollment.courseId,
        conceptName,
      );
      return NextResponse.json({ ok: true, sessionId: state.id });
    } catch (err) {
      logger.error("topics/feedback: startSession failed", {
        userId: session.user.id,
        conceptId,
        error: err instanceof Error ? err.message : String(err),
      });
      return NextResponse.json(
        { error: "Failed to start session" },
        { status: 500 },
      );
    }
  }

  try {
    await writeMemory({
      studentId: session.user.id,
      courseId: enrollment.courseId,
      type: "BEHAVIOR",
      content: PHRASING[action](conceptName),
      source: "student-feedback",
      confidence: 0.9,
    });
  } catch (err) {
    logger.error("topics/feedback: writeMemory failed", {
      userId: session.user.id,
      conceptId,
      action,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      { error: "Failed to record feedback" },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
