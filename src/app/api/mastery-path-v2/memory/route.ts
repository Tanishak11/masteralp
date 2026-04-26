import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isV2Enabled } from "@/lib/feature-flags";
import type { AgentMemoryType } from "@/generated/prisma/client";

const MEMORY_TYPES = ["MISCONCEPTION", "PREFERENCE", "GOAL", "FACT", "BEHAVIOR"] as const;

const createSchema = z.object({
  type: z.enum(MEMORY_TYPES),
  content: z.string().min(3).max(280),
  courseId: z.string().nullable().optional(),
});

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await isV2Enabled(session.user.id))) {
    return NextResponse.json({ error: "v2 not enabled" }, { status: 403 });
  }

  const rows = await db.agentMemory.findMany({
    where: { studentId: session.user.id, deletedAt: null },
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
  if (!(await isV2Enabled(session.user.id))) {
    return NextResponse.json({ error: "v2 not enabled" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body", issues: parsed.error.issues }, { status: 400 });
  }

  const row = await db.agentMemory.create({
    data: {
      studentId: session.user.id,
      courseId: parsed.data.courseId ?? null,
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

  return NextResponse.json({ entry: { ...row, updatedAt: row.updatedAt.toISOString() } }, { status: 201 });
}
