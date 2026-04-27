import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPathPlanStream } from "@/lib/agents/path-planner-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/mastery-path/plan/stream?courseId=...
 *
 * Server-Sent Events endpoint for live path-planner generation. Each event in
 * the underlying stream (tool_start, tool_end, text, guardrail_start/end,
 * payload, done, error) is forwarded as a discrete SSE event. The client
 * consumes this via fetch + ReadableStream — EventSource doesn't pass NextAuth
 * cookies cleanly so we use streaming fetch instead.
 *
 * The route always regenerates: it's only called by the client when there's no
 * cache or the student clicked "Regenerate". The cached-load case uses the
 * scripted-replay path instead (no network).
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const courseId = url.searchParams.get("courseId");
  if (!courseId) {
    return NextResponse.json({ error: "courseId is required" }, { status: 400 });
  }

  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true, course: { select: { universityId: true } } },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "Not enrolled in this course" }, { status: 404 });
  }

  const studentId = session.user.id;
  const universityId = enrollment.course.universityId;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        );
      };
      try {
        for await (const ev of getPathPlanStream({ studentId, courseId, universityId })) {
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
      "Cache-Control": "no-cache, no-transform, no-store",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
