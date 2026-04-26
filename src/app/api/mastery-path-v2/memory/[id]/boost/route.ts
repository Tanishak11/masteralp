import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isV2Enabled } from "@/lib/feature-flags";

/// Confidence the memory reader sorts by descending. Bumping this surfaces the
/// memory more often in subsequent planner runs without adding a new column —
/// the reader is already sorted by confidence and capped at 50 entries.
const BOOST_CONFIDENCE = 0.95;

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_req: Request, ctx: Ctx) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await isV2Enabled(session.user.id))) {
    return NextResponse.json({ error: "v2 not enabled" }, { status: 403 });
  }

  const { id } = await ctx.params;
  const existing = await db.agentMemory.findFirst({
    where: { id, studentId: session.user.id, deletedAt: null },
    select: { id: true },
  });
  if (!existing) return NextResponse.json({ error: "not found" }, { status: 404 });

  const row = await db.agentMemory.update({
    where: { id },
    data: { confidence: BOOST_CONFIDENCE },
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

  return NextResponse.json({ entry: { ...row, updatedAt: row.updatedAt.toISOString() } });
}
