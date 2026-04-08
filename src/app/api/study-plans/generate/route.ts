import { generateStudyPlan } from "@/lib/services/study-plan";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();
  const { studentId, courseId } = body;

  const targetStudentId = studentId ?? userId;

  if (targetStudentId !== userId) {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (user?.role !== "PROFESSOR" && user?.role !== "UNIVERSITY_ADMIN") {
      return NextResponse.json(
        { error: "Not authorized to generate plans for other students" },
        { status: 403 }
      );
    }
  }

  try {
    const plan = await generateStudyPlan(targetStudentId, courseId);
    return NextResponse.json(plan);
  } catch (err) {
    logger.error("Failed to generate study plan", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to generate study plan" },
      { status: 500 }
    );
  }
}
