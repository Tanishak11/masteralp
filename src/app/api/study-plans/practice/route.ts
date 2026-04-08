import { logger } from "@/lib/logger";
import { generateTopicPractice } from "@/lib/services/study-plan";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();
  const { topicName, courseId, count = 3, difficulty = "MEDIUM" } = body;

  if (!topicName || !courseId) {
    return NextResponse.json(
      { error: "topicName and courseId are required" },
      { status: 400 }
    );
  }

  try {
    const questions = await generateTopicPractice(
      userId,
      courseId,
      topicName,
      Math.min(count, 10),
      difficulty
    );
    return NextResponse.json({ questions });
  } catch (err) {
    logger.error("Practice generation failed", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to generate practice questions" },
      { status: 500 }
    );
  }
}
