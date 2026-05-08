import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { invalidatePathPlanCache } from "@/lib/agents/path-planner-runner";

/**
 * UX Wave 2 — student-side mutations on a single AgentMemory row.
 * Mirrors the v1 /api/mastery-path/memory/[id] route but lives under
 * /api/student/* so the new W2 surfaces don't depend on the v1 path.
 */

const patchSchema = z.object({
  content: z.string().min(3).max(280).optional(),
});

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !parsed.data.content) {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  const existing = await db.agentMemory.findFirst({
    where: { id, studentId: session.user.id, deletedAt: null },
    select: { id: true, courseId: true },
  });
  if (!existing) return NextResponse.json({ error: "not found" }, { status: 404 });

  const row = await db.agentMemory.update({
    where: { id },
    data: { content: parsed.data.content },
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
  if (existing.courseId) {
    await invalidatePathPlanCache(session.user.id, existing.courseId);
  }
  return NextResponse.json({ entry: { ...row, updatedAt: row.updatedAt.toISOString() } });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  const existing = await db.agentMemory.findFirst({
    where: { id, studentId: session.user.id, deletedAt: null },
    select: { id: true, courseId: true },
  });
  if (!existing) return NextResponse.json({ error: "not found" }, { status: 404 });
  await db.agentMemory.update({
    where: { id },
    data: { deletedAt: new Date() },
  });
  if (existing.courseId) {
    await invalidatePathPlanCache(session.user.id, existing.courseId);
  }
  return NextResponse.json({ ok: true });
}
