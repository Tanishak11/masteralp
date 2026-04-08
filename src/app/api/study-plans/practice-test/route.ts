import { logger } from "@/lib/logger";
import { generateFullPracticeTest } from "@/lib/services/study-plan";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();
  const { courseId, difficulty = "MEDIUM", questionCount = 10 } = body;

  if (!courseId) {
    return NextResponse.json(
      { error: "courseId is required" },
      { status: 400 }
    );
  }

  const validDifficulties = ["EASY", "MEDIUM", "HARD"];
  const safeDifficulty = validDifficulties.includes(difficulty)
    ? (difficulty as "EASY" | "MEDIUM" | "HARD")
    : "MEDIUM";

  const safeCount = Math.max(3, Math.min(Number(questionCount) || 10, 20));

  try {
    const result = await generateFullPracticeTest(
      userId,
      courseId,
      safeDifficulty,
      safeCount
    );
    return NextResponse.json(result);
  } catch (err) {
    logger.error("Practice test generation failed", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to generate practice test" },
      { status: 500 }
    );
  }
}
