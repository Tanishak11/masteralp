import { db } from "@/lib/db";
import {
  isWellCalibrated,
  isOverconfident,
  isUnderconfident,
} from "@/lib/services/gamification/calculations";

/**
 * Calibration feedback loop.
 *
 * After a student answers a practice question with a confidence level, we
 * compare their stated confidence to the actual outcome and return a short,
 * actionable insight. This is meant to be surfaced inline immediately after
 * each response — not as a vanity score, but as a teaching moment:
 *
 *   "You said you were confident, but this was wrong. Try thinking through
 *    your reasoning before committing to a confidence rating."
 *
 * It also returns a short trend signal so the student can see whether their
 * calibration is getting better or worse over their last 20 responses.
 */

export type CalibrationVerdict =
  | "well_calibrated"
  | "overconfident"
  | "underconfident";

export interface SingleResponseFeedback {
  verdict: CalibrationVerdict;
  /** Plain-English message to surface to the student */
  message: string;
  /** Optional coaching tip — what to do differently next time */
  tip: string | null;
}

export interface CalibrationTrend {
  /** Score 0-1 from the student's last 20 responses, higher = better calibrated */
  recentScore: number;
  /** Overall lifetime calibration score */
  lifetimeScore: number;
  /** Direction of recent change */
  direction: "improving" | "declining" | "stable";
  /** Short message describing the trend */
  message: string;
}

/**
 * Analyse a single just-submitted response. Pure function — no DB call.
 * Use immediately after `recordScoredPracticeResponse` to surface inline UI.
 */
export function analyzeResponse(
  isCorrect: boolean,
  confidenceLevel: number,
): SingleResponseFeedback {
  if (isWellCalibrated(isCorrect, confidenceLevel)) {
    if (isCorrect && confidenceLevel >= 4) {
      return {
        verdict: "well_calibrated",
        message: "Confident and correct — you know this one.",
        tip: null,
      };
    }
    if (!isCorrect && confidenceLevel <= 2) {
      return {
        verdict: "well_calibrated",
        message: "You weren't sure, and you were right to hesitate. Good calibration.",
        tip: "Keep flagging uncertainty — it helps MasterAlp target practice that fills gaps.",
      };
    }
    return {
      verdict: "well_calibrated",
      message: "Calibration was on point.",
      tip: null,
    };
  }

  if (isOverconfident(isCorrect, confidenceLevel)) {
    return {
      verdict: "overconfident",
      message: "You felt sure, but this was wrong. That's the most dangerous kind of error.",
      tip: "Before committing to high confidence, try explaining the answer in your own words first. If you can't, drop the rating.",
    };
  }

  if (isUnderconfident(isCorrect, confidenceLevel)) {
    return {
      verdict: "underconfident",
      message: "You weren't sure — but you got it. Trust your preparation more.",
      tip: "Notice that you knew this. Next time you feel this way, try a 4 first and only step down if you spot a real concern.",
    };
  }

  return {
    verdict: "well_calibrated",
    message: "",
    tip: null,
  };
}

/**
 * Compute the student's calibration trend over their most recent 20 practice
 * responses. Used to surface "your calibration is improving" or "it's slipping"
 * messages alongside individual response feedback.
 */
export async function computeCalibrationTrend(
  studentId: string,
  courseId: string,
): Promise<CalibrationTrend | null> {
  const [recent, lifetime] = await Promise.all([
    db.practiceResponse.findMany({
      where: { studentId, courseId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { isCorrect: true, confidence: true, createdAt: true },
    }),
    db.calibrationScore.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
      select: { score: true, totalResponses: true },
    }),
  ]);

  if (recent.length < 5) return null; // need a minimum sample to make a claim

  // Most recent half vs older half — measures direction of change
  const half = Math.floor(recent.length / 2);
  const recentHalf = recent.slice(0, half);
  const olderHalf = recent.slice(half);

  const calibratedFrac = (rows: typeof recent) =>
    rows.filter((r) => isWellCalibrated(r.isCorrect, r.confidence)).length /
    rows.length;

  const recentScore = calibratedFrac(recent);
  const recentHalfScore = calibratedFrac(recentHalf);
  const olderHalfScore = olderHalf.length > 0 ? calibratedFrac(olderHalf) : recentHalfScore;
  const lifetimeScore = lifetime?.score ?? recentScore;

  const delta = recentHalfScore - olderHalfScore;
  let direction: CalibrationTrend["direction"];
  let message: string;

  if (delta > 0.1) {
    direction = "improving";
    message = `Your calibration is improving — you're getting better at knowing what you know.`;
  } else if (delta < -0.1) {
    direction = "declining";
    message = `Your calibration has slipped recently. Slow down before committing to a confidence rating.`;
  } else {
    direction = "stable";
    if (recentScore >= 0.7) {
      message = `You're well calibrated — your confidence ratings match your accuracy.`;
    } else if (recentScore >= 0.5) {
      message = `Your calibration is steady but has room to grow.`;
    } else {
      message = `Your confidence ratings often miss the mark. Try slowing down on each question.`;
    }
  }

  return {
    recentScore,
    lifetimeScore,
    direction,
    message,
  };
}
