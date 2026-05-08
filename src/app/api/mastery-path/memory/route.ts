import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import type { AgentMemoryType } from "@/generated/prisma/client";
import { invalidatePathPlanCache } from "@/lib/agents/path-planner-runner";
import { embedAndPersistNow } from "@/lib/services/embeddings";

const MEMORY_TYPES = ["MISCONCEPTION", "PREFERENCE", "GOAL", "FACT", "BEHAVIOR"] as const;

const createSchema = z.object({
  type: z.enum(MEMORY_TYPES),
  content: z.string().min(3).max(280),
  /// Required: the course this memory is being created from. Use null to
  /// create a global (cross-course) memory; pass the courseId otherwise.
  courseId: z.string().min(1).nullable(),
});

/**
 * GET /api/mastery-path/memory?courseId=...
 * Returns memories scoped to the given course PLUS global (null courseId)
 * memories that apply across all of the student's courses.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const courseId = url.searchParams.get("courseId");
  if (!courseId) {
    return NextResponse.json({ error: "courseId is required" }, { status: 400 });
  }

  const enrolled = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrolled) {
    return NextResponse.json({ error: "Not enrolled in this course" }, { status: 404 });
  }

  const rows = await db.agentMemory.findMany({
    where: {
      studentId: session.user.id,
      deletedAt: null,
      OR: [{ courseId }, { courseId: null }],
    },
    orderBy: [{ updatedAt: "desc" }],
    take: 100,
    select: {
      id: true,
      type: true,
      content: true,
      source: true,
      confidence: true,
      courseId: true,
      updatedAt: true,
    },
  });

  return NextResponse.json({
    entries: rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() })),
  });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body", issues: parsed.error.issues }, { status: 400 });
  }

  if (parsed.data.courseId !== null) {
    const enrolled = await db.enrollment.findUnique({
      where: { courseId_studentId: { courseId: parsed.data.courseId, studentId: session.user.id } },
      select: { courseId: true },
    });
    if (!enrolled) {
      return NextResponse.json({ error: "Not enrolled in this course" }, { status: 404 });
    }
  }

  const row = await db.agentMemory.create({
    data: {
      studentId: session.user.id,
      courseId: parsed.data.courseId,
      type: parsed.data.type as AgentMemoryType,
      content: parsed.data.content,
      source: "user-edit",
      confidence: 1,
    },
    select: {
      id: true,
      type: true,
      content: true,
      source: true,
      confidence: true,
      courseId: true,
      updatedAt: true,
    },
  });

  // Phase 4 — embed the newly-created memory so semantic dedup works
  // when agents later write similar entries. Best-effort, fire-and-forget.
  void embedAndPersistNow({
    refType: "AgentMemory",
    refId: row.id,
    text: parsed.data.content,
  });

  if (parsed.data.courseId) {
    await invalidatePathPlanCache(session.user.id, parsed.data.courseId);
  }

  return NextResponse.json({ entry: { ...row, updatedAt: row.updatedAt.toISOString() } }, { status: 201 });
}
