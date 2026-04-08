import { logger } from "@/lib/logger";
import { getGamificationSummary } from "@/lib/services/gamification-scoring";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function GET(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const { searchParams } = new URL(req.url);
  const courseId = searchParams.get("courseId");

  if (!courseId) {
    return NextResponse.json(
      { error: "courseId is required" },
      { status: 400 }
    );
  }

  try {
    const summary = await getGamificationSummary(userId, courseId);
    return NextResponse.json(summary);
  } catch (err) {
    logger.error("Failed to get gamification summary", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to load gamification data" },
      { status: 500 }
    );
  }
}
