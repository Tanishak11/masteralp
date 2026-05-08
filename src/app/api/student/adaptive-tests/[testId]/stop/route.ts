import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * POST /api/student/adaptive-tests/[testId]/stop — student-initiated
 * early-stop for an adaptive test.
 *
 * Validates ownership, snapshots the current ability + SE into the
 * test's `abilityFinal` / `abilityFinalSE` fields, and flips status to
 * COMPLETED. The actual finalization helpers in
 * `src/lib/services/adaptive-test.ts` already exist — we delegate to
 * the dynamic import so this route stays import-light.
 */
export async function POST(
  _req: Request,
  { params }: { params: Promise<{ testId: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { testId } = await params;
  const test = await db.adaptiveTest.findUnique({
    where: { id: testId },
    select: { id: true, studentId: true, status: true },
  });
  if (!test || test.studentId !== session.user.id) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (test.status !== "ACTIVE") {
    return NextResponse.json({ ok: true, alreadyClosed: true });
  }

  // Use the snapshot helper to compute the final ability + SE, then
  // close the test.
  const mod = await import("@/lib/services/adaptive-test");
  const snap = await mod.readSnapshot(testId, session.user.id);
  if (!snap) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  await db.adaptiveTest.update({
    where: { id: testId },
    data: {
      status: "COMPLETED",
      abilityFinal: snap.abilityCurrent,
      abilityFinalSE: snap.seCurrent,
      completedAt: new Date(),
      outstandingQuestionId: null,
    },
  });
  return NextResponse.json({ ok: true });
}
