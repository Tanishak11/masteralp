import { db } from "@/lib/db";
import { getStreak } from "@/lib/services/streaks";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId");

  if (courseId) {
    const streak = await getStreak(userId, courseId);
    return NextResponse.json(streak);
  }

  const streaks = await db.studentStreak.findMany({
    where: { studentId: userId },
    include: { course: { select: { id: true, title: true, code: true } } },
  });

  return NextResponse.json(streaks);
}
