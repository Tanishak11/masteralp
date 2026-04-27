import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isV2Enabled } from "@/lib/feature-flags";
import { runAgent } from "@/lib/agents/orchestrator";
import { buildToolRegistry } from "@/lib/agents/tools";
import { reflectionAgent } from "@/lib/agents/definitions/reflection";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  sessionId: z.string().min(1),
  reflection: z.object({
    hardest: z.string().min(1).max(2000),
    nextAction: z.enum(["repeat", "move_on"]),
    teachBack: z.string().min(1).max(4000),
  }),
});

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!(await isV2Enabled(session.user.id))) {
    return NextResponse.json({ error: "v2 not enabled" }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body", issues: parsed.error.issues }, { status: 400 });
  }

  const studySession = await db.studySession.findFirst({
    where: { id: parsed.data.sessionId, studentId: session.user.id },
    select: { courseId: true, topicName: true },
  });
  if (!studySession) {
    return NextResponse.json({ error: "session not found" }, { status: 404 });
  }

  const course = await db.course.findUnique({
    where: { id: studySession.courseId },
    select: { universityId: true },
  });

  const { hardest, nextAction, teachBack } = parsed.data.reflection;
  const prompt = `Topic: ${studySession.topicName}
Student wants to: ${nextAction === "repeat" ? "repeat this topic" : "move on"}

Hardest part of the session (in their words):
${hardest}

Their teach-back (explaining the concept to a classmate):
${teachBack}

Distill what's worth remembering about this student. Write 0-3 memories. Be specific.`;

  try {
    const result = await runAgent({
      agent: reflectionAgent,
      ctx: {
        studentId: session.user.id,
        courseId: studySession.courseId,
        universityId: course?.universityId,
      },
      toolRegistry: buildToolRegistry(),
      input: prompt,
    });
    const memoryWrites = result.trace.toolCalls.filter(
      (c) => c.name === "memory_write" && !c.isError,
    ).length;
    return NextResponse.json({ ok: true, memoryWrites });
  } catch (err) {
    logger.error("v2 reflect: agent failed", {
      userId: session.user.id,
      sessionId: parsed.data.sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ ok: false, error: "reflection agent failed" }, { status: 500 });
  }
}
