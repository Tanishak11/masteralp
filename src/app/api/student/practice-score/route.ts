import { logger } from "@/lib/logger";
import {
  recordScoredPracticeResponse,
  checkAndAwardBadges,
  updateOverallReadiness,
  recordGamificationStreak,
  updateQuestProgress,
} from "@/lib/services/gamification-scoring";
import {
  analyzeResponse,
  computeCalibrationTrend,
} from "@/lib/services/calibration-feedback";
import { NextResponse } from "next/server";

import { requireAuth, isErrorResponse } from "@/lib/api-utils";
export async function POST(req: Request) {
  const authResult = await requireAuth();
  if (isErrorResponse(authResult)) return authResult;
  const { userId } = authResult;

  const body = await req.json();
  const {
    courseId,
    missionId,
    questionPrompt,
    questionType,
    difficulty = "MEDIUM",
    answer,
    isCorrect,
    confidenceLevel,
    topicName,
    conceptName,
    sourceReference,
  } = body;

  if (!courseId || questionPrompt === undefined || isCorrect === undefined || !confidenceLevel) {
    return NextResponse.json(
      { error: "courseId, questionPrompt, isCorrect, and confidenceLevel are required" },
      { status: 400 }
    );
  }

  try {
    const { response, points } = await recordScoredPracticeResponse({
      studentId: userId,
      courseId,
      missionId,
      questionPrompt,
      questionType: questionType ?? "MULTIPLE_CHOICE",
      difficulty,
      answer,
      isCorrect,
      confidenceLevel: Math.max(1, Math.min(5, Number(confidenceLevel))),
      topicName,
      conceptName,
      sourceReference,
    });

    await recordGamificationStreak(userId, courseId, "PRACTICE_COMPLETION");
    // Atlas Mountain — drives the journey's daily-streak ticker. Same trigger
    // as PRACTICE_COMPLETION since any scored practice counts as "studied today".
    await recordGamificationStreak(userId, courseId, "DAILY_STUDY");

    await updateQuestProgress(userId, courseId, "DAILY_PRACTICE");

    if (isCorrect && confidenceLevel >= 4) {
      await updateQuestProgress(userId, courseId, "DAILY_CALIBRATION");
    }

    const newBadges = await checkAndAwardBadges(userId, courseId);
    await updateOverallReadiness(userId, courseId);

    // Inline calibration feedback — pure analysis of this single response
    // plus a trend signal across recent practice. Surfaced in the UI right
    // after the answer to turn each response into a teaching moment.
    const calibrationFeedback = analyzeResponse(
      isCorrect,
      Math.max(1, Math.min(5, Number(confidenceLevel))),
    );
    const calibrationTrend = await computeCalibrationTrend(
      userId,
      courseId,
    ).catch(() => null);

    return NextResponse.json({
      responseId: response.id,
      points,
      isCorrect,
      confidence: confidenceLevel,
      newBadges,
      calibrationFeedback,
      calibrationTrend,
    });
  } catch (err) {
    logger.error("Failed to record practice score", { error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: "Failed to record practice score" },
      { status: 500 }
    );
  }
}
