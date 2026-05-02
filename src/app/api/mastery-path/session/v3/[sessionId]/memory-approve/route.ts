import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { writeMemory } from "@/lib/agents/memory/writer";
import type { AgentMemoryType } from "@/generated/prisma/client";

/**
 * POST /api/mastery-path/session/v3/[sessionId]/memory-approve — Phase 12 P12/2.
 *
 * Persists the student-approved (and optionally edited) memory
 * candidates emitted by `/memory-candidates`. Each entry is written
 * via the standard `writeMemory` path so the existing dedup +
 * embedding flow runs (a tweaked candidate that overlaps an existing
 * memory will fold into it).
 *
 * Body: `{ approved: [{ type, content }] }`. Empty list is fine —
 * the student rejected everything; we still return 200.
 *
 * Returns: `{ written: number, deduped: number }`.
 */

const memoryTypeEnum = z.enum([
  "MISCONCEPTION",
  "PREFERENCE",
  "GOAL",
  "FACT",
  "BEHAVIOR",
]);

const bodySchema = z.object({
  approved: z
    .array(
      z.object({
        type: memoryTypeEnum,
        content: z.string().min(3).max(280),
      }),
    )
    .max(8),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const auth = await requireAuth("STUDENT");
  if (isErrorResponse(auth)) return auth;
  const { userId } = auth;

  const { sessionId } = await params;

  const session = await db.studySession.findUnique({
    where: { id: sessionId },
    select: { studentId: true, courseId: true },
  });
  if (!session) {
    return NextResponse.json({ error: "session not found" }, { status: 404 });
  }
  if (session.studentId !== userId) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let body: z.infer<typeof bodySchema>;
  try {
    const raw = await req.json();
    const parsed = bodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "invalid body", issues: parsed.error.issues },
        { status: 400 },
      );
    }
    body = parsed.data;
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  if (body.approved.length === 0) {
    return NextResponse.json({ written: 0, deduped: 0 });
  }

  let written = 0;
  let deduped = 0;
  for (const entry of body.approved) {
    try {
      const result = await writeMemory({
        studentId: userId,
        courseId: session.courseId,
        type: entry.type as AgentMemoryType,
        content: entry.content,
        source: "reflection-approved",
        confidence: 0.85,
      });
      if (result.created) written += 1;
      else deduped += 1;
    } catch (err) {
      logger.warn("/memory-approve: writeMemory failed for one entry", {
        sessionId,
        type: entry.type,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return NextResponse.json({ written, deduped });
}
