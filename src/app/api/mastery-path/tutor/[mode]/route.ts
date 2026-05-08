import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  runAgentStream,
  type StreamCitation,
  type StreamArtifact,
} from "@/lib/agents/orchestrator-stream";
import { buildToolRegistry } from "@/lib/agents/tools";
import { getTutorAgent, TUTOR_AGENTS, type TutorMode } from "@/lib/agents/definitions/tutors";
import { buildTutorStudentContext } from "@/lib/agents/tutor-context";
import { classifyTrivial } from "@/lib/services/tutor/trivial-classifier";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const POST_HISTORY_LIMIT = 20;
const GET_HISTORY_LIMIT = 30;

const bodySchema = z.object({
  courseId: z.string().min(1),
  question: z.string().min(2).max(2000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(8000) }))
    .max(POST_HISTORY_LIMIT)
    .optional(),
});

type Ctx = { params: Promise<{ mode: string }> };

function isKnownMode(mode: string): mode is TutorMode {
  return mode in TUTOR_AGENTS;
}

export async function GET(req: Request, ctx: Ctx) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { mode } = await ctx.params;
  if (!isKnownMode(mode)) {
    return NextResponse.json({ error: `unknown tutor mode: ${mode}` }, { status: 404 });
  }

  const url = new URL(req.url);
  const courseId = url.searchParams.get("courseId");
  if (!courseId) {
    return NextResponse.json({ error: "courseId required" }, { status: 400 });
  }

  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "Not enrolled in this course" }, { status: 404 });
  }

  const rows = await db.tutorMessage.findMany({
    where: { studentId: session.user.id, courseId, mode },
    orderBy: { createdAt: "desc" },
    take: GET_HISTORY_LIMIT,
    select: { id: true, role: true, content: true, createdAt: true },
  });

  return NextResponse.json({
    messages: rows
      .map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))
      .reverse(),
  });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { mode } = await ctx.params;
  if (!isKnownMode(mode)) {
    return NextResponse.json({ error: `unknown tutor mode: ${mode}` }, { status: 404 });
  }

  const url = new URL(req.url);
  const courseId = url.searchParams.get("courseId");
  if (!courseId) {
    return NextResponse.json({ error: "courseId required" }, { status: 400 });
  }

  await db.tutorMessage.deleteMany({
    where: { studentId: session.user.id, courseId, mode },
  });

  return NextResponse.json({ ok: true });
}

export async function POST(req: Request, ctx: Ctx) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { mode } = await ctx.params;
  const agent = getTutorAgent(mode);
  if (!agent || !isKnownMode(mode)) {
    return NextResponse.json({ error: `unknown tutor mode: ${mode}` }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body", issues: parsed.error.issues }, { status: 400 });
  }

  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId: parsed.data.courseId, studentId: session.user.id } },
    select: { courseId: true, course: { select: { universityId: true } } },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "Not enrolled in this course" }, { status: 404 });
  }

  const messages = [
    ...(parsed.data.history ?? []).map((m) => ({ role: m.role, content: m.content })),
    { role: "user" as const, content: parsed.data.question },
  ];

  const studentContext = await buildTutorStudentContext({
    studentId: session.user.id,
    courseId: enrollment.courseId,
  });

  // Persist the user turn up front so the thread is durable even if the
  // assistant stream errors mid-flight. Citations / assistant text get
  // written in the SSE finally block once the answer fully assembles.
  await db.tutorMessage.create({
    data: {
      studentId: session.user.id,
      courseId: enrollment.courseId,
      mode,
      role: "user",
      content: { text: parsed.data.question },
    },
  });

  // Master-only trivial-message short-circuit. Greetings / thanks /
  // capability probes don't need an LLM call — we stream a single canned
  // reply, persist it, and skip the agent entirely. Other modes use a
  // structured surface (or are concept-scoped chat) where this isn't a
  // concern. Keeps the property the recent commits established: no wall
  // of text on "hi".
  if (mode === "master") {
    const canned = classifyTrivial(parsed.data.question);
    if (canned) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          const send = (event: string, data: unknown) => {
            controller.enqueue(
              encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
            );
          };
          send("text", { kind: "text", delta: canned });
          send("provenance", { kind: "provenance", level: 4 });
          send("done", { kind: "done", stopReason: "trivial" });
          await db.tutorMessage
            .create({
              data: {
                studentId: session.user.id,
                courseId: enrollment.courseId,
                mode,
                role: "assistant",
                content: {
                  text: canned,
                  citations: [],
                  guardrailReason: null,
                  provenanceLevel: 4,
                },
              },
            })
            .catch(() => {});
          controller.close();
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
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      let assembledText = "";
      const citations = new Map<string, StreamCitation>();
      // Master mode emits artifacts via tools (create_study_guide /
      // create_quiz). We accumulate them here so we can persist them on
      // the assistant TutorMessage's content.artifact field — that's how
      // ArtifactCards survive a page reload.
      let lastArtifact: StreamArtifact | null = null;
      let guardrailReason: string | null = null;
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
          extraSystemContext: studentContext || undefined,
        })) {
          send(ev.kind, ev);
          if (ev.kind === "text") assembledText += ev.delta;
          else if (ev.kind === "citations") {
            for (const c of ev.sources) citations.set(c.chunkId, c);
          } else if (ev.kind === "artifact") {
            lastArtifact = ev.artifact;
          } else if (ev.kind === "guardrail") guardrailReason = ev.reason;
        }
      } catch (err) {
        send("error", { message: err instanceof Error ? err.message : String(err) });
      } finally {
        // Phase 24 — derive a 5-level provenance signal once the stream
        // is fully assembled, push it to the client, and persist it on
        // the assistant TutorMessage.content for re-render after reload.
        const provenanceLevel = deriveProvenanceLevel({
          citationCount: citations.size,
          guardrailReason,
          textLength: assembledText.trim().length,
        });
        send("provenance", { kind: "provenance", level: provenanceLevel });

        if (assembledText.trim().length > 0 || lastArtifact !== null) {
          // Cast through unknown — StreamArtifact.payload is intentionally
          // `unknown` (the orchestrator doesn't know guide vs quiz shape)
          // but Prisma's Json column accepts any JSON-serializable value.
          // The shape is enforced at the tool layer.
          const content = {
            text: assembledText,
            citations: Array.from(citations.values()),
            guardrailReason,
            provenanceLevel,
            ...(lastArtifact ? { artifact: lastArtifact } : {}),
          } as unknown as import("@/generated/prisma/client").Prisma.InputJsonValue;
          await db.tutorMessage
            .create({
              data: {
                studentId: session.user.id,
                courseId: enrollment.courseId,
                mode,
                role: "assistant",
                content,
              },
            })
            .catch(() => {});
        }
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

/**
 * Phase 24 — heuristic derivation of the 5-level provenance signal.
 *
 * Until the orchestrator surfaces per-citation cosine and per-claim
 * grounding, we lean on the strongest signals we already have:
 *   - guardrail fired → speculative (level 5)
 *   - 2+ citations    → verbatim/near-verbatim (level 1)
 *   - 1 citation      → paraphrased (level 2)
 *   - empty answer    → speculative (level 5)
 *   - otherwise       → general subject knowledge (level 4)
 *
 * Level 3 (concept-anchored, no chunk) is reserved for a future pass
 * where the orchestrator emits a "anchored to concept X" signal even
 * when retrieval returns no chunks.
 */
function deriveProvenanceLevel({
  citationCount,
  guardrailReason,
  textLength,
}: {
  citationCount: number;
  guardrailReason: string | null;
  textLength: number;
}): 1 | 2 | 3 | 4 | 5 {
  if (textLength === 0) return 5;
  if (guardrailReason) return 5;
  if (citationCount >= 2) return 1;
  if (citationCount === 1) return 2;
  return 4;
}
