import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { readSnapshot } from "@/lib/services/adaptive-test";

/**
 * GET /api/student/adaptive-tests/[testId]/snapshot — slim snapshot for
 * the W3 SeThermometer / DifficultyTrack panels to poll while the test
 * is running.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ testId: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const { testId } = await params;
  const snap = await readSnapshot(testId, session.user.id);
  if (!snap) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({
    snapshot: {
      seCurrent: snap.seCurrent,
      targetSE: snap.targetSE,
      abilityCurrent: snap.abilityCurrent,
      itemsServed: snap.itemsServed.map((it, i) => ({
        index: i + 1,
        difficulty: it.irt.b,
        correct: it.isCorrect,
      })),
      status: snap.status,
    },
  });
}
