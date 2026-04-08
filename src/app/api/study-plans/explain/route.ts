import { logger } from "@/lib/logger";
import { generateTopicExplanation } from "@/lib/services/study-plan";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();
  const { topicName, courseId } = body;

  if (!topicName || !courseId) {
    return NextResponse.json(
      { error: "topicName and courseId are required" },
      { status: 400 }
    );
  }

  try {
    const explanation = await generateTopicExplanation(
      userId,
      courseId,
      topicName
    );
    return NextResponse.json({ explanation });
  } catch (err) {
    logger.error("Explanation generation failed", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to generate explanation" },
      { status: 500 }
    );
  }
}
