import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { runAgent } from "@/lib/agents/orchestrator";
import { buildToolRegistry } from "@/lib/agents/tools";
import { defineTool } from "@/lib/agents/tools/registry";
import { reflectionAgent } from "@/lib/agents/definitions/reflection";
import type { AgentTool } from "@/lib/agents/types";

/**
 * POST /api/mastery-path/session/v3/[sessionId]/memory-candidates — Phase 12 P12/2.
 *
 * Runs `reflectionAgent` in DRAFT mode: the per-call tool registry has
 * `memory_write` swapped for a no-op capture stub, so the agent's
 * proposed memories are recorded as candidates without ever hitting
 * AgentMemory. The student edits/approves/rejects them in
 * MemoryApprovalCard, then `/memory-approve` writes the kept ones.
 *
 * Returns: `{ candidates: [{ type, content }] }`.
 */

const memoryTypeEnum = z.enum([
  "MISCONCEPTION",
  "PREFERENCE",
  "GOAL",
  "FACT",
  "BEHAVIOR",
]);

type CandidateType = z.infer<typeof memoryTypeEnum>;

type Candidate = { type: CandidateType; content: string };

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { sessionId } = await params;

  const session = await db.studySession.findUnique({
    where: { id: sessionId },
    select: {
      studentId: true,
      courseId: true,
      topicName: true,
    },
  });
  if (!session) {
    return NextResponse.json({ error: "session not found" }, { status: 404 });
  }
  if (session.studentId !== userId) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // Pull the session signals the agent will reflect on:
  //   - per-question correctness
  //   - sourceTopicName for wrong answers (lets the agent name a
  //     specific misconception)
  //   - the student's teach-back text (if scored this session)
  const [answered, teachBack] = await Promise.all([
    db.sessionQuestion
      .findMany({
        where: { sessionId, isCorrect: { not: null } },
        orderBy: { sortOrder: "asc" },
        select: {
          isCorrect: true,
          questionText: true,
          sourceTopicName: true,
          confidenceBefore: true,
        },
      })
      .catch(() => []),
    db.reflectionScore
      .findUnique({
        where: { sessionId },
        select: { teachBackText: true },
      })
      .catch(() => null),
  ]);

  const total = answered.length;
  const correct = answered.reduce((s, q) => s + (q.isCorrect ? 1 : 0), 0);
  const wrong = answered.filter((q) => !q.isCorrect);
  const wrongTopics = uniqueTopics(wrong.map((q) => q.sourceTopicName));

  const accuracyLine = total > 0
    ? `${correct}/${total} correct (${Math.round((correct / total) * 100)}%)`
    : "no questions answered yet";

  const prompt = [
    `Topic: ${session.topicName}`,
    `Session result: ${accuracyLine}`,
    wrongTopics.length > 0
      ? `Concepts they missed: ${wrongTopics.join(", ")}`
      : `No specific concept missed.`,
    teachBack?.teachBackText
      ? `Their teach-back attempt:\n${teachBack.teachBackText.slice(0, 1500)}`
      : `(No teach-back text this session.)`,
    "",
    "Distill what's worth remembering about THIS STUDENT (not the topic).",
    "Write 0-3 short memories per your rules. Skip if nothing is genuinely new or actionable.",
  ].join("\n");

  // ─── Build a draft-mode registry: memory_write becomes capture-only ──
  const captured: Candidate[] = [];
  const captureWriteTool = defineTool(
    "memory_write",
    "Save one short, declarative fact about the student (≤280 chars).",
    z.object({
      type: memoryTypeEnum,
      content: z.string().min(3).max(280),
      confidence: z.number().min(0).max(1).optional(),
      source: z.string().optional(),
    }),
    async (args) => {
      captured.push({ type: args.type, content: args.content.trim() });
      return { ok: true, captured: true };
    },
  );

  const draftRegistry = buildToolRegistry();
  draftRegistry.set("memory_write", captureWriteTool as unknown as AgentTool);

  try {
    await runAgent({
      agent: reflectionAgent,
      ctx: {
        studentId: userId,
        courseId: session.courseId,
      },
      toolRegistry: draftRegistry,
      input: prompt,
    });
  } catch (err) {
    logger.warn("/memory-candidates: reflection agent failed; returning empty", {
      sessionId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ candidates: [] });
  }

  // De-dupe by content (lowercase) — the agent occasionally repeats
  // a memory in two slightly different phrasings.
  const seen = new Set<string>();
  const candidates = captured.filter((c) => {
    const key = c.content.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return NextResponse.json({ candidates });
}

function uniqueTopics(topics: (string | null)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of topics) {
    if (!t) continue;
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= 5) break;
  }
  return out;
}
