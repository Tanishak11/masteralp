import { logger } from "@/lib/logger";
import {
  generateBossRound,
  submitBossRound,
  getBossRoundHistory,
} from "@/lib/services/boss-round";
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
    const history = await getBossRoundHistory(userId, courseId);
    return NextResponse.json(history);
  } catch (err) {
    logger.error("Failed to get boss round history", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to load boss round history" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();
  const { courseId, assessmentId, action, attemptId, submissions } = body;

  if (!courseId) {
    return NextResponse.json(
      { error: "courseId is required" },
      { status: 400 }
    );
  }

  try {
    if (action === "submit" && attemptId && submissions) {
      const result = await submitBossRound(
        attemptId,
        userId,
        submissions
      );
      return NextResponse.json(result);
    }

    const { attempt, questions } = await generateBossRound(
      userId,
      courseId,
      assessmentId
    );
    return NextResponse.json({ attemptId: attempt.id, questions });
  } catch (err) {
    logger.error("Boss round operation failed", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to process boss round" },
      { status: 500 }
    );
  }
}
