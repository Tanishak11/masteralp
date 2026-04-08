import { db } from "@/lib/db";

export interface RiskScore {
  studentId: string;
  courseId: string;
  score: number;
  level: "low" | "medium" | "high" | "critical";
  factors: RiskFactor[];
}

interface RiskFactor {
  name: string;
  weight: number;
  value: number;
  description: string;
}

/**
 * Computes a composite risk score (0-100) for a student in a course.
 * Higher scores = higher risk of failing / needing intervention.
 *
 * Factors:
 * - Recent assessment performance (30%)
 * - Performance trend (declining scores) (20%)
 * - Misconception density (20%)
 * - Engagement (days since last activity) (15%)
 * - Confidence calibration (high confidence + wrong answers) (15%)
 */
export async function computeRiskScore(
  studentId: string,
  courseId: string
): Promise<RiskScore> {
  const [attempts, mastery, streak] = await Promise.all([
    db.assessmentAttempt.findMany({
      where: {
        studentId,
        assessment: { courseId },
        status: "GRADED",
      },
      select: {
        percentage: true,
        startedAt: true,
        responses: {
          select: {
            isCorrect: true,
            confidence: true,
          },
        },
      },
      orderBy: { startedAt: "desc" },
      take: 10,
    }),
    db.conceptMastery.findMany({
      where: { studentId, courseId },
      select: {
        score: true,
        level: true,
        hasMisconceptions: true,
      },
    }),
    db.studentStreak.findFirst({
      where: { studentId, courseId },
      select: {
        currentStreak: true,
        lastActivityDate: true,
      },
    }),
  ]);

  const factors: RiskFactor[] = [];

  const scores = attempts
    .map((a) => a.percentage)
    .filter((p): p is number => p !== null);

  const avgScore = scores.length > 0
    ? scores.reduce((a, b) => a + b, 0) / scores.length
    : 0;
  const performanceRisk = scores.length > 0
    ? Math.max(0, 100 - avgScore)
    : 80;

  factors.push({
    name: "Assessment performance",
    weight: 0.3,
    value: performanceRisk,
    description:
      scores.length > 0
        ? `Average score: ${Math.round(avgScore)}%`
        : "No assessments completed",
  });

  let trendRisk = 50;
  if (scores.length >= 3) {
    const recent = scores.slice(0, 3);
    const older = scores.slice(3, 6);
    if (older.length > 0) {
      const recentAvg = recent.reduce((a, b) => a + b, 0) / recent.length;
      const olderAvg = older.reduce((a, b) => a + b, 0) / older.length;
      const diff = olderAvg - recentAvg;
      trendRisk = diff > 0 ? Math.min(100, diff * 3) : Math.max(0, 20 + diff);
    }
  }

  factors.push({
    name: "Performance trend",
    weight: 0.2,
    value: trendRisk,
    description:
      trendRisk > 50
        ? "Scores are declining"
        : trendRisk < 30
        ? "Scores are improving"
        : "Scores are stable",
  });

  const misconceptionCount = mastery.filter((m) => m.hasMisconceptions).length;
  const totalConcepts = mastery.length || 1;
  const misconceptionRisk = Math.min(
    100,
    (misconceptionCount / totalConcepts) * 200
  );

  factors.push({
    name: "Misconception density",
    weight: 0.2,
    value: misconceptionRisk,
    description: `${misconceptionCount} of ${totalConcepts} concepts flagged`,
  });

  const daysSinceActivity = streak?.lastActivityDate
    ? Math.floor(
        (Date.now() - new Date(streak.lastActivityDate).getTime()) /
          (1000 * 60 * 60 * 24)
      )
    : 30;
  const engagementRisk = Math.min(100, daysSinceActivity * 10);

  factors.push({
    name: "Engagement",
    weight: 0.15,
    value: engagementRisk,
    description:
      daysSinceActivity === 0
        ? "Active today"
        : `${daysSinceActivity} days since last activity`,
  });

  let miscalibrationRisk = 30;
  const allResponses = attempts.flatMap((a) => a.responses);
  const highConfWrong = allResponses.filter(
    (r) =>
      (r.confidence === "HIGH" || r.confidence === "VERY_HIGH") &&
      r.isCorrect === false
  ).length;
  const totalResponses = allResponses.length || 1;
  miscalibrationRisk = Math.min(100, (highConfWrong / totalResponses) * 300);

  factors.push({
    name: "Confidence calibration",
    weight: 0.15,
    value: miscalibrationRisk,
    description:
      highConfWrong > 0
        ? `${highConfWrong} high-confidence wrong answers`
        : "Well-calibrated",
  });

  const compositeScore = Math.round(
    factors.reduce((sum, f) => sum + f.value * f.weight, 0)
  );

  const level: RiskScore["level"] =
    compositeScore >= 75
      ? "critical"
      : compositeScore >= 50
      ? "high"
      : compositeScore >= 30
      ? "medium"
      : "low";

  return {
    studentId,
    courseId,
    score: compositeScore,
    level,
    factors,
  };
}
