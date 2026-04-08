import { db } from "@/lib/db";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId");

  const where: Record<string, unknown> = { studentId: userId };
  if (courseId) where.courseId = courseId;

  const [concepts, topics] = await Promise.all([
    db.conceptMastery.findMany({
      where,
      include: {
        concept: { select: { name: true, sortOrder: true } },
        course: { select: { title: true, code: true } },
      },
      orderBy: { score: "asc" },
    }),
    db.topicMastery.findMany({
      where,
      include: {
        topic: { select: { name: true, sortOrder: true } },
        course: { select: { title: true, code: true } },
      },
      orderBy: { score: "asc" },
    }),
  ]);

  return NextResponse.json({ concepts, topics });
}
