import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * GET /api/student/memory/export — JSON dump of every memory the student
 * owns (active + soft-deleted, with timestamps so the student knows the
 * full picture of what Atlas has remembered about them).
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const rows = await db.agentMemory.findMany({
    where: { studentId: session.user.id },
    orderBy: [{ updatedAt: "desc" }],
    select: {
      id: true,
      type: true,
      content: true,
      source: true,
      confidence: true,
      courseId: true,
      evidenceEventIds: true,
      createdAt: true,
      updatedAt: true,
      deletedAt: true,
    },
  });
  const body = {
    student: { id: session.user.id, email: session.user.email },
    exportedAt: new Date().toISOString(),
    count: rows.length,
    memories: rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      deletedAt: r.deletedAt ? r.deletedAt.toISOString() : null,
    })),
  };
  return new NextResponse(JSON.stringify(body, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="atlas-memory-${new Date()
        .toISOString()
        .slice(0, 10)}.json"`,
    },
  });
}
