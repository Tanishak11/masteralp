/**
 * Phase 19 — GET /api/student/peer/queue
 *
 * Returns the count of currently-WAITING REAL sessions, broken down
 * by (courseId, conceptId), so the lobby can show "3 students are
 * already waiting on this concept".
 *
 * Auth: any authenticated user.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(req.url);
  const courseId = url.searchParams.get("courseId");
  const conceptId = url.searchParams.get("conceptId");

  const where = {
    status: "WAITING" as const,
    kind: "REAL" as const,
    ...(courseId ? { courseId } : {}),
    ...(conceptId ? { conceptId } : {}),
  };
  const count = await db.peerSession.count({ where });
  return NextResponse.json({ waitingCount: count });
}
