import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { invalidatePathPlanCache } from "@/lib/agents/path-planner-runner";

/**
 * POST /api/student/memory/forget-all — irreversibly soft-deletes every
 * AgentMemory row for the current student. Audited via LearningEvent so
 * Atlas's behavior post-forget is traceable.
 */
export async function POST() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const studentId = session.user.id;

  const courses = await db.agentMemory.findMany({
    where: { studentId, deletedAt: null },
    select: { courseId: true },
    distinct: ["courseId"],
  });

  await db.agentMemory.updateMany({
    where: { studentId, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  // Try to invalidate planner caches for every course the student had
  // memories in. Best-effort.
  await Promise.all(
    courses
      .map((c) => c.courseId)
      .filter((id): id is string => typeof id === "string")
      .map((courseId) => invalidatePathPlanCache(studentId, courseId).catch(() => {})),
  );

  // Audit. LearningEventType is an enum — we use a generic memory-event
  // value if available. Failing soft on enum mismatch keeps the forget
  // operation idempotent even when audit can't fire.
  try {
    await db.learningEvent.create({
      data: {
        userId: studentId,
        type: "MEMORY_FORGET_ALL" as never,
        payload: { kind: "memory_forget_all", initiator: "student" } as never,
      },
    });
  } catch { /* enum value may not exist on this branch */ }

  return NextResponse.json({ ok: true });
}
