import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isV2Enabled } from "@/lib/feature-flags";
import { runAgentStream } from "@/lib/agents/orchestrator-stream";
import { buildToolRegistry } from "@/lib/agents/tools";
import { getTutorAgent } from "@/lib/agents/definitions/tutors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  question: z.string().min(2).max(2000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(8000) }))
    .max(20)
    .optional(),
});

type Ctx = { params: Promise<{ mode: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await isV2Enabled(session.user.id))) {
    return NextResponse.json({ error: "v2 not enabled" }, { status: 403 });
  }

  const { mode } = await ctx.params;
  const agent = getTutorAgent(mode);
  if (!agent) {
    return NextResponse.json({ error: `unknown tutor mode: ${mode}` }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body", issues: parsed.error.issues }, { status: 400 });
  }

  const enrollment = await db.enrollment.findFirst({
    where: { studentId: session.user.id },
    orderBy: { enrolledAt: "desc" },
    select: { courseId: true, course: { select: { universityId: true } } },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "not enrolled in any course" }, { status: 400 });
  }

  const messages = [
    ...(parsed.data.history ?? []).map((m) => ({ role: m.role, content: m.content })),
    { role: "user" as const, content: parsed.data.question },
  ];

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      try {
        for await (const ev of runAgentStream({
          agent,
          ctx: {
            studentId: session.user.id,
            courseId: enrollment.courseId,
            universityId: enrollment.course.universityId,
          },
          toolRegistry: buildToolRegistry(),
          input: messages,
        })) {
          send(ev.kind, ev);
        }
      } catch (err) {
        send("error", { message: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
