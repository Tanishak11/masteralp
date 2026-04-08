import { db } from "@/lib/db";
import { logEvent } from "@/lib/services/events";
import {
  DEFAULT_SCORING,
  DEFAULT_READINESS_WEIGHTS,
  type ReadinessWeights,
} from "@/lib/types/gamification";
import {
  readinessLabelFromScore,
  topicMasteryStateFromMetrics,
} from "@/lib/types/mastery";
import {
  calculatePoints,
  isWellCalibrated,
  isOverconfident,
  isUnderconfident,
} from "@/lib/services/gamification/calculations";

// Re-export pure scoring helpers so existing import paths keep working.
export {
  calculatePoints,
  isWellCalibrated,
  isOverconfident,
  isUnderconfident,
};

// ── Record a practice response with scoring ──

export async function recordScoredPracticeResponse(params: {
  studentId: string;
  courseId: string;
  missionId?: string;
  questionPrompt: string;
  questionType: string;
  difficulty: string;
  answer: unknown;
  isCorrect: boolean;
  confidenceLevel: number;
  topicName?: string;
  conceptName?: string;
  sourceReference?: string;
}) {
  const points = calculatePoints(
    params.isCorrect,
    params.confidenceLevel,
    params.difficulty
  );

  const difficultyMultiplier =
    DEFAULT_SCORING.difficultyMultiplier[params.difficulty] ?? 1.0;

  // Error classification — only runs for wrong answers. Lets per-error
  // practice targeting (#3) pull the right next question for this mistake.
  let errorType: "CONCEPTUAL" | "PROCEDURAL" | "COMPUTATIONAL" | "CARELESS" | "TERMINOLOGY" | "PREREQUISITE" | "UNCATEGORISED" | null = null;
  let errorTag: string | null = null;
  if (!params.isCorrect) {
    const recentSameTopicErrors = params.topicName
      ? await db.practiceResponse.count({
          where: {
            studentId: params.studentId,
            courseId: params.courseId,
            topicName: params.topicName,
            isCorrect: false,
            createdAt: {
              gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000), // last 14 days
            },
          },
        })
      : 0;

    const { classifyErrorHeuristic } = await import(
      "@/lib/services/error-classifier"
    );
    const result = classifyErrorHeuristic({
      isCorrect: params.isCorrect,
      confidenceLevel: params.confidenceLevel,
      difficulty: params.difficulty,
      questionType: params.questionType,
      recentSameTopicErrors,
    });
    if (result) {
      errorType = result.errorType;
      errorTag = result.errorTag;
    }
  }

  const response = await db.practiceResponse.create({
    data: {
      studentId: params.studentId,
      courseId: params.courseId,
      missionId: params.missionId,
      questionPrompt: params.questionPrompt,
      questionType: params.questionType,
      difficulty: params.difficulty as "EASY" | "MEDIUM" | "HARD",
      answer: params.answer ? JSON.parse(JSON.stringify(params.answer)) : null,
      isCorrect: params.isCorrect,
      confidence: params.confidenceLevel,
      pointsAwarded: points,
      difficultyMultiplier,
      topicName: params.topicName,
      conceptName: params.conceptName,
      sourceReference: params.sourceReference,
      errorType: errorType,
      errorTag: errorTag,
    },
  });

  await logEvent({
    type: "PRACTICE_SCORED",
    userId: params.studentId,
    courseId: params.courseId,
    payload: {
      responseId: response.id,
      isCorrect: params.isCorrect,
      confidence: params.confidenceLevel,
      points,
      difficulty: params.difficulty,
      topicName: params.topicName,
    },
  });

  await Promise.all([
    updateCalibrationScore(params.studentId, params.courseId),
    updateTopicReadiness(
      params.studentId,
      params.courseId,
      params.topicName ?? "General"
    ),
    awardXp(params.studentId, params.courseId, Math.max(0, points), "practice_answer", response.id),
  ]);

  return { response, points };
}

// ── Calibration Score ──

export async function updateCalibrationScore(
  studentId: string,
  courseId: string
) {
  const recentResponses = await db.practiceResponse.findMany({
    where: { studentId, courseId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { isCorrect: true, confidence: true },
  });

  if (recentResponses.length === 0) return;

  let wellCalibrated = 0;
  let overconfident = 0;
  let underconfident = 0;

  for (const r of recentResponses) {
    if (isWellCalibrated(r.isCorrect, r.confidence)) wellCalibrated++;
    if (isOverconfident(r.isCorrect, r.confidence)) overconfident++;
    if (isUnderconfident(r.isCorrect, r.confidence)) underconfident++;
  }

  const total = recentResponses.length;
  const score = total > 0 ? wellCalibrated / total : 0.5;

  const existing = await db.calibrationScore.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
    select: { calibrationHistory: true },
  });

  const history = (
    (existing?.calibrationHistory as { date: string; score: number }[]) ?? []
  ).slice(-49);
  history.push({ date: new Date().toISOString(), score });

  await db.calibrationScore.upsert({
    where: { studentId_courseId: { studentId, courseId } },
    update: {
      score,
      totalResponses: total,
      wellCalibratedCount: wellCalibrated,
      overconfidentCount: overconfident,
      underconfidentCount: underconfident,
      calibrationHistory: JSON.parse(JSON.stringify(history)),
    },
    create: {
      studentId,
      courseId,
      score,
      totalResponses: total,
      wellCalibratedCount: wellCalibrated,
      overconfidentCount: overconfident,
      underconfidentCount: underconfident,
      calibrationHistory: JSON.parse(JSON.stringify(history)),
    },
  });

  await logEvent({
    type: "CALIBRATION_UPDATED",
    userId: studentId,
    courseId,
    payload: { score, wellCalibrated, overconfident, underconfident, total },
  });
}

// ── Topic Readiness ──

export async function updateTopicReadiness(
  studentId: string,
  courseId: string,
  topicName: string
) {
  const responses = await db.practiceResponse.findMany({
    where: { studentId, courseId, topicName },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { isCorrect: true, confidence: true, createdAt: true },
  });

  if (responses.length === 0) return;

  const correctCount = responses.filter((r) => r.isCorrect).length;
  const accuracy = correctCount / responses.length;

  const calibratedCount = responses.filter((r) =>
    isWellCalibrated(r.isCorrect, r.confidence)
  ).length;
  const calibration = calibratedCount / responses.length;

  const recentHalf = responses.slice(0, Math.ceil(responses.length / 2));
  const olderHalf = responses.slice(Math.ceil(responses.length / 2));
  const recentAccuracy =
    recentHalf.length > 0
      ? recentHalf.filter((r) => r.isCorrect).length / recentHalf.length
      : 0;
  const olderAccuracy =
    olderHalf.length > 0
      ? olderHalf.filter((r) => r.isCorrect).length / olderHalf.length
      : 0;
  const improvementTrend = recentAccuracy - olderAccuracy;

  const masteryState = topicMasteryStateFromMetrics(
    accuracy * 100,
    calibration,
    responses.length,
    improvementTrend
  );

  const readinessScore = calculateTopicReadiness(
    accuracy,
    calibration,
    improvementTrend,
    responses.length
  );
  const readinessLabel = readinessLabelFromScore(readinessScore);

  const existing = await db.topicReadiness.findUnique({
    where: {
      studentId_courseId_topicName: { studentId, courseId, topicName },
    },
    select: { history: true },
  });

  const history = (
    (existing?.history as { date: string; score: number }[]) ?? []
  ).slice(-29);
  history.push({ date: new Date().toISOString(), score: readinessScore });

  await db.topicReadiness.upsert({
    where: {
      studentId_courseId_topicName: { studentId, courseId, topicName },
    },
    update: {
      masteryState,
      readinessScore,
      readinessLabel,
      practiceAccuracy: accuracy,
      calibrationScore: calibration,
      improvementTrend,
      practiceCount: responses.length,
      lastPracticedAt: responses[0]?.createdAt ?? new Date(),
      history: JSON.parse(JSON.stringify(history)),
    },
    create: {
      studentId,
      courseId,
      topicName,
      masteryState,
      readinessScore,
      readinessLabel,
      practiceAccuracy: accuracy,
      calibrationScore: calibration,
      improvementTrend,
      practiceCount: responses.length,
      lastPracticedAt: responses[0]?.createdAt ?? new Date(),
      history: JSON.parse(JSON.stringify(history)),
    },
  });
}

function calculateTopicReadiness(
  accuracy: number,
  calibration: number,
  improvementTrend: number,
  practiceCount: number
): number {
  const accuracyComponent = accuracy * 100 * 0.45;
  const calibrationComponent = calibration * 100 * 0.25;
  const improvementComponent =
    Math.min(1, Math.max(0, improvementTrend + 0.5)) * 100 * 0.15;
  const practiceComponent = Math.min(1, practiceCount / 20) * 100 * 0.15;

  return Math.min(
    100,
    Math.max(
      0,
      Math.round(
        accuracyComponent +
          calibrationComponent +
          improvementComponent +
          practiceComponent
      )
    )
  );
}

// ── Overall Readiness ──

export async function updateOverallReadiness(
  studentId: string,
  courseId: string,
  weights: ReadinessWeights = DEFAULT_READINESS_WEIGHTS
) {
  const [topicReadiness, calibration, studyPlan, streak] = await Promise.all([
    db.topicReadiness.findMany({
      where: { studentId, courseId },
    }),
    db.calibrationScore.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
    }),
    db.studyPlan.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
      include: { missions: { select: { status: true } } },
    }),
    db.studentStreak.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
    }),
  ]);

  const avgAccuracy =
    topicReadiness.length > 0
      ? topicReadiness.reduce((s, t) => s + t.practiceAccuracy, 0) /
        topicReadiness.length
      : 0;
  const practiceAccuracyScore = avgAccuracy * 100;

  const calibrationScoreVal = (calibration?.score ?? 0.5) * 100;

  const weakTopics = topicReadiness.filter((t) => t.practiceAccuracy < 0.5);
  const improvedWeak = weakTopics.filter((t) => t.improvementTrend > 0);
  const weakTopicImprovement =
    weakTopics.length > 0
      ? (improvedWeak.length / weakTopics.length) * 100
      : 100;

  const totalMissions = studyPlan?.missions.length ?? 0;
  const completedMissions =
    studyPlan?.missions.filter((m) => m.status === "COMPLETED").length ?? 0;
  const studyPlanCompletion =
    totalMissions > 0 ? (completedMissions / totalMissions) * 100 : 0;

  const lastActivity = streak?.lastActivityDate;
  const daysSinceActivity = lastActivity
    ? Math.floor(
        (Date.now() - new Date(lastActivity).getTime()) /
          (1000 * 60 * 60 * 24)
      )
    : 30;
  const recencyScore = Math.max(0, 100 - daysSinceActivity * 10);

  const readinessScore = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        practiceAccuracyScore * weights.practiceAccuracy +
          calibrationScoreVal * weights.calibration +
          weakTopicImprovement * weights.weakTopicImprovement +
          studyPlanCompletion * weights.studyPlanCompletion +
          recencyScore * weights.recency
      )
    )
  );

  const readinessLabel = readinessLabelFromScore(readinessScore);

  await db.overallReadiness.upsert({
    where: { studentId_courseId: { studentId, courseId } },
    update: {
      readinessScore,
      readinessLabel,
      practiceAccuracyWeight: practiceAccuracyScore,
      calibrationWeight: calibrationScoreVal,
      weakTopicWeight: weakTopicImprovement,
      studyPlanWeight: studyPlanCompletion,
      recencyWeight: recencyScore,
    },
    create: {
      studentId,
      courseId,
      readinessScore,
      readinessLabel,
      practiceAccuracyWeight: practiceAccuracyScore,
      calibrationWeight: calibrationScoreVal,
      weakTopicWeight: weakTopicImprovement,
      studyPlanWeight: studyPlanCompletion,
      recencyWeight: recencyScore,
    },
  });

  await logEvent({
    type: "READINESS_UPDATED",
    userId: studentId,
    courseId,
    payload: {
      readinessScore,
      readinessLabel,
      practiceAccuracy: practiceAccuracyScore,
      calibration: calibrationScoreVal,
      weakTopicImprovement,
      studyPlanCompletion,
      recency: recencyScore,
    },
  });

  return { readinessScore, readinessLabel };
}

// ── XP System ──

export async function awardXp(
  studentId: string,
  courseId: string | undefined,
  amount: number,
  reason: string,
  sourceId?: string
) {
  if (amount <= 0) return;

  await db.xpEvent.create({
    data: {
      studentId,
      courseId,
      amount,
      reason,
      sourceType: reason,
      sourceId,
    },
  });

  const weekStart = getWeekStart(new Date());

  await db.studentXp.upsert({
    where: {
      studentId_courseId: { studentId, courseId: courseId ?? "global" },
    },
    update: {
      totalXp: { increment: amount },
      weeklyXp: { increment: amount },
    },
    create: {
      studentId,
      courseId: courseId ?? "global",
      totalXp: amount,
      weeklyXp: amount,
      weekStartDate: weekStart,
    },
  });

  await logEvent({
    type: "XP_EARNED",
    userId: studentId,
    courseId,
    payload: { amount, reason, sourceId },
  });
}

export async function getStudentXp(studentId: string, courseId?: string) {
  const xp = await db.studentXp.findUnique({
    where: {
      studentId_courseId: {
        studentId,
        courseId: courseId ?? "global",
      },
    },
  });

  return {
    totalXp: xp?.totalXp ?? 0,
    weeklyXp: xp?.weeklyXp ?? 0,
    level: xp?.level ?? 1,
  };
}

export async function getRecentXpEvents(
  studentId: string,
  courseId?: string,
  limit = 20
) {
  return db.xpEvent.findMany({
    where: { studentId, ...(courseId ? { courseId } : {}) },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

// ── Badge System ──

export async function checkAndAwardBadges(
  studentId: string,
  courseId: string
) {
  const [calibration, topicReadiness, streakData, bossRounds, practiceCount] =
    await Promise.all([
      db.calibrationScore.findUnique({
        where: { studentId_courseId: { studentId, courseId } },
      }),
      db.topicReadiness.findMany({
        where: { studentId, courseId },
      }),
      db.gamificationStreak.findMany({
        where: { studentId, courseId },
      }),
      db.bossRoundAttempt.findMany({
        where: { studentId, courseId, passed: true },
      }),
      db.practiceResponse.count({ where: { studentId, courseId } }),
    ]);

  const existingBadges = await db.studentBadge.findMany({
    where: { studentId, courseId },
    select: { badgeId: true },
  });
  const existingBadgeIds = new Set(existingBadges.map((b) => b.badgeId));

  const allBadges = await db.badge.findMany();
  const newBadges: string[] = [];

  for (const badge of allBadges) {
    if (existingBadgeIds.has(badge.id)) continue;

    const threshold = badge.threshold as Record<string, number> | null;
    if (!threshold) continue;

    let earned = false;

    switch (badge.slug) {
      case "calibrated-thinker":
        earned = (calibration?.wellCalibratedCount ?? 0) >= (threshold.wellCalibratedCount ?? 10);
        break;
      case "no-guesswork":
        earned =
          practiceCount >= (threshold.minResponses ?? 15) &&
          (calibration?.overconfidentCount ?? 0) / Math.max(1, calibration?.totalResponses ?? 1) <=
            (threshold.maxOverconfidentRate ?? 0.15);
        break;
      case "locked-in": {
        const dailyStreak = streakData.find((s) => s.type === "DAILY_STUDY");
        earned = (dailyStreak?.currentStreak ?? 0) >= (threshold.streakDays ?? 7);
        break;
      }
      case "ten-streak": {
        const dailyStreak2 = streakData.find((s) => s.type === "DAILY_STUDY");
        earned = (dailyStreak2?.currentStreak ?? 0) >= (threshold.streakDays ?? 14);
        break;
      }
      case "bounce-back":
        earned = topicReadiness.some(
          (t) => t.improvementTrend * 100 >= (threshold.improvementPercent ?? 30)
        );
        break;
      case "retake-ready": {
        const overall = await db.overallReadiness.findUnique({
          where: { studentId_courseId: { studentId, courseId } },
        });
        earned = (overall?.readinessScore ?? 0) >= (threshold.readinessScore ?? 85);
        break;
      }
      case "boss-slayer":
        earned = bossRounds.length >= (threshold.bossRoundsPassed ?? 1);
        break;
      case "first-mastery":
        earned =
          topicReadiness.filter((t) => t.masteryState === "MASTERED").length >=
          (threshold.topicsMastered ?? 1);
        break;
      case "recovery-mode": {
        const recoveries = await db.gradeRecoveryRecord.count({
          where: { studentId },
        });
        earned = recoveries >= (threshold.recoveriesCompleted ?? 1);
        break;
      }
      case "professor-material-master": {
        const materialCount = await db.material.count({
          where: {
            userId: studentId,
            courseId,
            processingStatus: "READY",
          },
        });
        earned = materialCount >= (threshold.materialsUploaded ?? 3);
        break;
      }
    }

    if (earned) {
      await db.studentBadge.create({
        data: { studentId, badgeId: badge.id, courseId },
      });
      newBadges.push(badge.slug);

      await logEvent({
        type: "BADGE_UNLOCKED",
        userId: studentId,
        courseId,
        payload: { badgeSlug: badge.slug, badgeName: badge.name },
      });

      await awardXp(studentId, courseId, 25, "badge_unlock", badge.id);
    }
  }

  return newBadges;
}

export async function getStudentBadges(studentId: string, courseId?: string) {
  return db.studentBadge.findMany({
    where: { studentId, ...(courseId ? { courseId } : {}) },
    include: { badge: true },
    orderBy: { unlockedAt: "desc" },
  });
}

// ── Enhanced Streaks ──

export async function recordGamificationStreak(
  studentId: string,
  courseId: string,
  streakType: "DAILY_STUDY" | "WEAK_TOPIC_IMPROVEMENT" | "CALIBRATION" | "PRACTICE_COMPLETION" | "RETAKE_PREP"
) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const streak = await db.gamificationStreak.findUnique({
    where: {
      studentId_courseId_type: { studentId, courseId, type: streakType },
    },
  });

  if (!streak) {
    await db.gamificationStreak.create({
      data: {
        studentId,
        courseId,
        type: streakType,
        currentStreak: 1,
        longestStreak: 1,
        lastActivityDate: today,
      },
    });
    return 1;
  }

  const lastActivity = streak.lastActivityDate;
  const sameDay =
    lastActivity &&
    lastActivity.getFullYear() === today.getFullYear() &&
    lastActivity.getMonth() === today.getMonth() &&
    lastActivity.getDate() === today.getDate();

  if (sameDay) return streak.currentStreak;

  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const isConsecutive =
    lastActivity &&
    lastActivity.getFullYear() === yesterday.getFullYear() &&
    lastActivity.getMonth() === yesterday.getMonth() &&
    lastActivity.getDate() === yesterday.getDate();

  const newStreak = isConsecutive ? streak.currentStreak + 1 : 1;

  await db.gamificationStreak.update({
    where: {
      studentId_courseId_type: { studentId, courseId, type: streakType },
    },
    data: {
      currentStreak: newStreak,
      longestStreak: Math.max(streak.longestStreak, newStreak),
      lastActivityDate: today,
    },
  });

  return newStreak;
}

export async function getGamificationStreaks(
  studentId: string,
  courseId: string
) {
  return db.gamificationStreak.findMany({
    where: { studentId, courseId },
  });
}

// ── Quest System ──

export async function getDailyQuests(studentId: string, courseId: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  return db.questProgress.findMany({
    where: {
      studentId,
      courseId,
      createdAt: { gte: today, lt: tomorrow },
    },
    orderBy: { createdAt: "asc" },
  });
}

export async function updateQuestProgress(
  studentId: string,
  courseId: string,
  questType: string,
  increment = 1
) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const quest = await db.questProgress.findFirst({
    where: {
      studentId,
      courseId,
      questType,
      isCompleted: false,
      createdAt: { gte: today, lt: tomorrow },
    },
  });

  if (!quest) return null;

  const newCurrent = Math.min(quest.target, quest.current + increment);
  const justCompleted = newCurrent >= quest.target && !quest.isCompleted;

  await db.questProgress.update({
    where: { id: quest.id },
    data: {
      current: newCurrent,
      isCompleted: justCompleted ? true : undefined,
      completedAt: justCompleted ? new Date() : undefined,
    },
  });

  if (justCompleted) {
    await awardXp(studentId, courseId, quest.xpReward, "quest_complete", quest.id);
    await logEvent({
      type: "QUEST_COMPLETED",
      userId: studentId,
      courseId,
      payload: { questType, title: quest.title, xpReward: quest.xpReward },
    });
  }

  return { completed: justCompleted, current: newCurrent, target: quest.target };
}

// ── Gamification Summary ──

export async function getGamificationSummary(
  studentId: string,
  courseId: string
) {
  const [
    xp,
    calibration,
    topicReadiness,
    overallReadinessData,
    badges,
    streaks,
    quests,
    recentXp,
  ] = await Promise.all([
    getStudentXp(studentId, courseId),
    db.calibrationScore.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
    }),
    db.topicReadiness.findMany({
      where: { studentId, courseId },
      orderBy: { readinessScore: "asc" },
    }),
    db.overallReadiness.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
    }),
    getStudentBadges(studentId, courseId),
    getGamificationStreaks(studentId, courseId),
    getDailyQuests(studentId, courseId),
    getRecentXpEvents(studentId, courseId, 10),
  ]);

  return {
    xp,
    calibration: calibration
      ? {
          score: calibration.score,
          totalResponses: calibration.totalResponses,
          wellCalibrated: calibration.wellCalibratedCount,
          overconfident: calibration.overconfidentCount,
          underconfident: calibration.underconfidentCount,
        }
      : null,
    topicReadiness: topicReadiness.map((t) => ({
      topicName: t.topicName,
      masteryState: t.masteryState,
      readinessScore: t.readinessScore,
      readinessLabel: t.readinessLabel,
      practiceAccuracy: t.practiceAccuracy,
      calibrationScore: t.calibrationScore,
      improvementTrend: t.improvementTrend,
      practiceCount: t.practiceCount,
    })),
    overallReadiness: overallReadinessData
      ? {
          score: overallReadinessData.readinessScore,
          label: overallReadinessData.readinessLabel,
        }
      : null,
    badges: badges.map((b) => ({
      slug: b.badge.slug,
      name: b.badge.name,
      description: b.badge.description,
      category: b.badge.category,
      iconName: b.badge.iconName,
      unlockedAt: b.unlockedAt,
    })),
    streaks: streaks.map((s) => ({
      type: s.type,
      current: s.currentStreak,
      longest: s.longestStreak,
    })),
    quests,
    recentXp: recentXp.map((e) => ({
      amount: e.amount,
      reason: e.reason,
      createdAt: e.createdAt,
    })),
  };
}

function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}
