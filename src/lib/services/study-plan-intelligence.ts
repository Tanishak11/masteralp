import { db } from "@/lib/db";
import { computeForgettingRisk, type ConceptForgettingRisk } from "@/lib/services/forgetting-risk";
import { composeDailyMissions, type ComposedMission, type DailyComposition } from "@/lib/services/daily-composer";

// ── Types ──

export interface SmartStudyView {
  greeting: string;
  statusMessage: string;

  metrics: StudyMetrics;
  nextAction: NextAction | null;
  todayFocus: TodayFocus;
  quickStudySuggestions: QuickStudySuggestion[];
  weakAreas: WeakAreaInsight[];
  progressData: ProgressData;
  confidenceInsights: ConfidenceInsights | null;

  plans: SmartPlan[];
  topicMastery: TopicMasteryItem[];
  gamification: GamificationSummary;

  /** Aggregated freshness signal across all plans — surfaces a refresh
   *  banner on the main study plan page when any plan needs regeneration. */
  freshness: FreshnessSummary;

  /** Active learning session the student can resume. */
  activeSession: { sessionId: string; topicName: string; phase: string; courseId: string } | null;

  /** True when the student has no plans yet but the smart endpoint has
   *  kicked off cold-start generation in the background. The UI should
   *  show a friendly "building your plan" state and refetch periodically
   *  until plans appear. Added by the smart route, not by computeSmartStudyView. */
  isBuildingPlan?: boolean;

  /** Memory Radar: per-concept forgetting risk data for visualization.
   *  Shows strong/fragile/decaying/misunderstood/never_learned states. */
  memoryRadar: ConceptForgettingRisk[];

  /** Daily composition from the weighted bucket engine. */
  dailyComposition: DailyComposition | null;
}

export interface FreshnessSummary {
  isStale: boolean;
  reason: string | null;
  staleSince: string | null; // ISO timestamp
  /** Number of plans currently flagged as stale */
  stalePlanCount: number;
}

export interface TopicMasteryItem {
  topicName: string;
  masteryState: string;
  readinessScore: number;
  readinessLabel: string;
  practiceAccuracy: number;
  calibrationScore: number;
  improvementTrend: number;
  practiceCount: number;
  courseId: string;
  courseName: string;
}

export interface GamificationSummary {
  xp: { totalXp: number; weeklyXp: number; level: number };
  streaks: { type: string; current: number; longest: number }[];
  badges: { slug: string; name: string; description: string; category: string; iconName: string | null; unlockedAt: string }[];
  quests: { id: string; questType: string; title: string; description: string | null; target: number; current: number; xpReward: number; isCompleted: boolean; courseId: string }[];
  recentXp: { amount: number; reason: string; createdAt: string }[];
}

export interface StudyMetrics {
  readinessScore: number;
  readinessLevel: string;
  streakDays: number;
  totalXp: number;
  level: number;
  weeklyXp: number;
  completedToday: number;
  totalToday: number;
  totalMissionsCompleted: number;
  totalMissions: number;
  calibrationScore: number | null;
  overconfidentCount: number;
  underconfidentCount: number;
}

export interface NextAction {
  type: "misconception" | "gap" | "practice" | "retake_prep" | "micro_lesson" | "review";
  title: string;
  reason: string;
  estimatedMinutes: number;
  missionId: string | null;
  courseId: string;
  courseName: string;
  urgency: "critical" | "important" | "recommended";
  masteryScore: number | null;
}

export interface TodayFocus {
  missions: SmartMission[];
  estimatedMinutes: number;
  completedCount: number;
  totalCount: number;
}

export interface QuickStudySuggestion {
  title: string;
  description: string;
  type: "micro_lesson" | "practice_drill" | "review_explanation" | "boss_round";
  estimatedMinutes: number;
  reason: string;
  courseId: string;
  topicName: string | null;
  missionId: string | null;
}

export interface WeakAreaInsight {
  name: string;
  score: number;
  type: "misconception" | "gap" | "unstable";
  reason: string;
  missionId: string | null;
  courseId: string;
  trend: "improving" | "declining" | "stagnant" | "new";
  urgency: "critical" | "important" | "recommended";
  confidenceSignal: string | null;
  estimatedMinutes: number;
}

export interface ProgressData {
  overallTrend: "improving" | "declining" | "stable";
  improvementVelocity: number;
  recentWins: RecentWin[];
  weeklyActivity: DayActivity[];
  missionsCompletedThisWeek: number;
  streakMessage: string;
}

export interface RecentWin {
  title: string;
  description: string;
  date: string;
  type: "mission_completed" | "mastery_improved" | "streak_milestone" | "badge_earned";
}

export interface DayActivity {
  label: string;
  completed: number;
  total: number;
  isToday: boolean;
}

export interface ConfidenceInsights {
  calibrationScore: number;
  totalResponses: number;
  overconfidentTopics: string[];
  underconfidentTopics: string[];
  wellCalibratedCount: number;
  message: string;
  recommendation: string;
}

export interface LastAttemptContext {
  attemptId: string;
  assessmentId: string;
  assessmentTitle: string;
  percentage: number;
  submittedAt: string;
  weakTopicNames: string[];
}

export interface SmartPlan {
  id: string;
  status: string;
  progressState: string | null;
  overview: string | null;
  readinessScore: number | null;
  readinessLevel: string | null;
  version: number;
  /** Surfaced from `assessmentContext.lastAttempt` so the UI can render
   *  a "From your <Assessment X> attempt — 67%" banner without an extra
   *  query. Stamped by materializeAttemptIntoStudyPlan and preserved
   *  across the async LLM upgrade pass in generateStudyPlan. */
  lastAttempt: LastAttemptContext | null;
  materialContext: Record<string, unknown> | null;
  assessmentContext: Record<string, unknown> | null;
  course: { id: string; title: string; code: string };
  missions: SmartMission[];
}

export interface SmartMission {
  id: string;
  type: string;
  title: string;
  description: string | null;
  explanation: string | null;
  sourceAttribution: Record<string, unknown>[] | null;
  difficulty: string | null;
  estimatedMinutes: number | null;
  priority: number;
  rationale: string | null;
  practiceQuestions: Record<string, unknown>[] | null;
  readinessStatus: string | null;
  masteryScore: number | null;
  status: string;
  targetDate: string | null;
  items: { id: string; type: string; title: string; isCompleted: boolean; sortOrder: number }[];
  urgency: "critical" | "important" | "recommended";
  whyShown: string;
}

// ── Core computation ──

export async function computeSmartStudyView(studentId: string): Promise<SmartStudyView> {
  const now = new Date();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  const weekAgo = new Date(now);
  weekAgo.setDate(weekAgo.getDate() - 7);

  const [plans, streakRows, xpData, recentXpEvents, recentBadges, calibrationData, topicReadiness, allBadges, activeQuests, gamStreaks, activeSessionRow] =
    await Promise.all([
      db.studyPlan.findMany({
        where: { studentId },
        include: {
          course: { select: { id: true, title: true, code: true } },
          missions: {
            include: { items: { orderBy: { sortOrder: "asc" } } },
            orderBy: { sortOrder: "asc" },
          },
        },
        orderBy: { updatedAt: "desc" },
      }),

      db.studentStreak.findMany({
        where: { studentId },
        select: { currentStreak: true, longestStreak: true, courseId: true },
      }),

      db.studentXp.findFirst({
        where: { studentId },
        select: { totalXp: true, weeklyXp: true, level: true },
      }),

      db.xpEvent.findMany({
        where: { studentId, createdAt: { gte: weekAgo } },
        select: { amount: true, reason: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),

      db.studentBadge.findMany({
        where: { studentId, unlockedAt: { gte: weekAgo } },
        include: { badge: { select: { name: true, description: true } } },
        orderBy: { unlockedAt: "desc" },
        take: 5,
      }),

      db.calibrationScore.findFirst({
        where: { studentId },
        orderBy: { updatedAt: "desc" },
        select: {
          score: true,
          totalResponses: true,
          wellCalibratedCount: true,
          overconfidentCount: true,
          underconfidentCount: true,
        },
      }),

      db.topicReadiness.findMany({
        where: { studentId },
        select: {
          topicName: true,
          masteryState: true,
          readinessScore: true,
          readinessLabel: true,
          improvementTrend: true,
          practiceAccuracy: true,
          calibrationScore: true,
          practiceCount: true,
          courseId: true,
        },
        orderBy: { readinessScore: "asc" },
      }),

      db.studentBadge.findMany({
        where: { studentId },
        include: { badge: { select: { slug: true, name: true, description: true, category: true, iconName: true } } },
        orderBy: { unlockedAt: "desc" },
      }),

      db.questProgress.findMany({
        where: { studentId, isCompleted: false },
        select: { id: true, courseId: true, questType: true, title: true, description: true, target: true, current: true, xpReward: true, isCompleted: true },
      }),

      db.gamificationStreak.findMany({
        where: { studentId },
        select: { type: true, currentStreak: true, longestStreak: true },
      }),

      db.studySession.findFirst({
        where: { studentId, status: "ACTIVE" },
        select: { id: true, topicName: true, currentPhase: true, courseId: true },
        orderBy: { updatedAt: "desc" },
      }),
    ]);

  const activePlans = plans.filter((p) => p.status === "ACTIVE");
  const allMissions = activePlans.flatMap((p) =>
    p.missions.map((m) => ({ ...m, courseId: p.course.id, courseName: `${p.course.code} · ${p.course.title}` }))
  );

  const maxStreak = streakRows.reduce((max, s) => Math.max(max, s.currentStreak), 0);

  const completedMissions = allMissions.filter((m) => m.status === "COMPLETED");
  const incompleteMissions = allMissions.filter((m) => m.status !== "COMPLETED");
  const totalMissions = allMissions.length;
  const totalCompleted = completedMissions.length;

  const todayMissions = computeTodayMissions(allMissions, todayStart, tomorrowStart);
  const todayCompleted = todayMissions.filter((m) => m.status === "COMPLETED").length;

  // Compute metrics
  const bestReadiness = activePlans.reduce(
    (best, p) => (p.readinessScore != null && p.readinessScore > best.score ? { score: p.readinessScore, level: p.readinessLevel ?? "NOT_STARTED" } : best),
    { score: 0, level: "NOT_STARTED" }
  );

  const metrics: StudyMetrics = {
    readinessScore: bestReadiness.score,
    readinessLevel: bestReadiness.level,
    streakDays: maxStreak,
    totalXp: xpData?.totalXp ?? 0,
    level: xpData?.level ?? 1,
    weeklyXp: xpData?.weeklyXp ?? 0,
    completedToday: todayCompleted,
    totalToday: todayMissions.length,
    totalMissionsCompleted: totalCompleted,
    totalMissions,
    calibrationScore: calibrationData?.score ?? null,
    overconfidentCount: calibrationData?.overconfidentCount ?? 0,
    underconfidentCount: calibrationData?.underconfidentCount ?? 0,
  };

  // Rank incomplete missions by smart priority
  const rankedMissions = rankMissionsBySmartPriority(incompleteMissions, topicReadiness);

  // Compute next action
  const nextAction = computeNextAction(rankedMissions, activePlans);

  // Compute today's focus
  const todayFocus = computeTodayFocus(todayMissions, rankedMissions);

  // Compute quick study suggestions
  const quickStudySuggestions = computeQuickStudy(rankedMissions, topicReadiness);

  // Compute weak areas
  const weakAreas = computeWeakAreas(rankedMissions, topicReadiness);

  // Compute progress data
  const progressData = computeProgressData(
    allMissions,
    recentXpEvents,
    recentBadges,
    completedMissions,
    maxStreak,
    topicReadiness
  );

  // Compute confidence insights
  const confidenceInsights = computeConfidenceInsights(
    calibrationData
      ? {
          score: calibrationData.score,
          totalResponses: calibrationData.totalResponses,
          wellCalibrated: calibrationData.wellCalibratedCount,
          overconfident: calibrationData.overconfidentCount,
          underconfident: calibrationData.underconfidentCount,
        }
      : null,
    topicReadiness
  );

  // Build smart plans
  const smartPlans: SmartPlan[] = activePlans.map((p) => {
    // Surface assessmentContext.lastAttempt as a top-level field on the
    // SmartPlan so the UI doesn't have to dig through a generic JSON
    // blob. Stamped by materializeAttemptIntoStudyPlan.
    const ctx = p.assessmentContext as Record<string, unknown> | null;
    const rawLastAttempt =
      ctx && typeof ctx === "object" && "lastAttempt" in ctx
        ? (ctx.lastAttempt as Record<string, unknown> | null)
        : null;
    const lastAttempt =
      rawLastAttempt && typeof rawLastAttempt === "object"
        ? ({
            attemptId: String(rawLastAttempt.attemptId ?? ""),
            assessmentId: String(rawLastAttempt.assessmentId ?? ""),
            assessmentTitle: String(rawLastAttempt.assessmentTitle ?? ""),
            percentage: Number(rawLastAttempt.percentage ?? 0),
            submittedAt: String(rawLastAttempt.submittedAt ?? ""),
            weakTopicNames: Array.isArray(rawLastAttempt.weakTopicNames)
              ? (rawLastAttempt.weakTopicNames as unknown[]).map((s) => String(s))
              : [],
          } as LastAttemptContext)
        : null;

    return {
      id: p.id,
      status: p.status,
      progressState: p.progressState,
      overview: p.overview,
      readinessScore: p.readinessScore,
      readinessLevel: p.readinessLevel,
      version: p.version,
      lastAttempt,
      materialContext: p.materialContext as Record<string, unknown> | null,
      assessmentContext: p.assessmentContext as Record<string, unknown> | null,
      course: p.course,
      missions: p.missions.map((m) => enrichMission(m, topicReadiness)),
    };
  });

  // Build personalized copy
  const greeting = buildGreeting(now);
  const statusMessage = buildStatusMessage(metrics, activePlans.length, rankedMissions.length, progressData.overallTrend);

  const courseNameMap = new Map(activePlans.map(p => [p.course.id, `${p.course.code} · ${p.course.title}`]));

  const topicMastery: TopicMasteryItem[] = topicReadiness.map(t => ({
    topicName: t.topicName,
    masteryState: t.masteryState,
    readinessScore: t.readinessScore,
    readinessLabel: t.readinessLabel,
    practiceAccuracy: t.practiceAccuracy,
    calibrationScore: t.calibrationScore,
    improvementTrend: t.improvementTrend,
    practiceCount: t.practiceCount,
    courseId: t.courseId,
    courseName: courseNameMap.get(t.courseId) ?? "",
  }));

  const gamification: GamificationSummary = {
    xp: { totalXp: xpData?.totalXp ?? 0, weeklyXp: xpData?.weeklyXp ?? 0, level: xpData?.level ?? 1 },
    streaks: gamStreaks.map(s => ({ type: s.type, current: s.currentStreak, longest: s.longestStreak })),
    badges: allBadges.map(b => ({
      slug: b.badge.slug,
      name: b.badge.name,
      description: b.badge.description,
      category: b.badge.category,
      iconName: b.badge.iconName,
      unlockedAt: b.unlockedAt.toISOString(),
    })),
    quests: activeQuests.map(q => ({
      id: q.id,
      questType: q.questType,
      title: q.title,
      description: q.description,
      target: q.target,
      current: q.current,
      xpReward: q.xpReward,
      isCompleted: q.isCompleted,
      courseId: q.courseId,
    })),
    recentXp: recentXpEvents.map(e => ({
      amount: e.amount,
      reason: e.reason,
      createdAt: e.createdAt.toISOString(),
    })),
  };

  // ── Memory Radar + Daily Composition ─────────────────────────────────
  // Compute forgetting risk for the first active plan's course, or all
  // courses if multi-course. Also run the daily composer for each course.
  let memoryRadar: ConceptForgettingRisk[] = [];
  let dailyComposition: DailyComposition | null = null;

  if (activePlans.length > 0) {
    const primaryCourseId = activePlans[0].course.id;
    try {
      const [radar, composition] = await Promise.all([
        computeForgettingRisk(studentId, primaryCourseId),
        composeDailyMissions(studentId, primaryCourseId),
      ]);
      memoryRadar = radar;
      dailyComposition = composition;
    } catch {
      // Non-critical — the page still works without these
    }
  }

  // Aggregate freshness across plans — used by the UI to show a refresh
  // banner when the plan is being regenerated based on new activity.
  const { planFreshness } = await import("@/lib/services/study-plan-freshness");
  let stalePlanCount = 0;
  let earliestStale: { staleSince: Date; reason: string } | null = null;
  for (const p of activePlans) {
    const f = planFreshness(p.materialContext);
    if (f.isStale && f.staleSince) {
      stalePlanCount++;
      if (!earliestStale || f.staleSince < earliestStale.staleSince) {
        earliestStale = { staleSince: f.staleSince, reason: f.reason ?? "manual" };
      }
    }
  }
  const freshness: FreshnessSummary = {
    isStale: stalePlanCount > 0,
    reason: earliestStale?.reason ?? null,
    staleSince: earliestStale?.staleSince.toISOString() ?? null,
    stalePlanCount,
  };

  return {
    greeting,
    statusMessage,
    metrics,
    nextAction,
    todayFocus,
    quickStudySuggestions,
    weakAreas,
    progressData,
    confidenceInsights,
    plans: smartPlans,
    topicMastery,
    gamification,
    freshness,
    activeSession: activeSessionRow
      ? { sessionId: activeSessionRow.id, topicName: activeSessionRow.topicName, phase: activeSessionRow.currentPhase, courseId: activeSessionRow.courseId }
      : null,
    memoryRadar,
    dailyComposition,
  };
}

// ── Prioritization engine ──

interface RankedMission {
  id: string;
  type: string;
  title: string;
  description: string | null;
  explanation: string | null;
  difficulty: string | null;
  estimatedMinutes: number | null;
  priority: number;
  rationale: string | null;
  masteryScore: number | null;
  readinessStatus: string | null;
  status: string;
  targetDate: Date | null;
  courseId: string;
  courseName: string;
  items: { id: string; type: string; title: string; isCompleted: boolean; sortOrder: number }[];
  smartPriority: number;
  urgency: "critical" | "important" | "recommended";
  whyShown: string;
}

/**
 * Recency decay: a mission generated 60 days ago was based on a snapshot
 * of the student that no longer reflects reality. We don't drop it, but we
 * gently down-weight it so fresher signals naturally rise.
 *
 * - 0-7 days old:  multiplier 1.0  (full weight)
 * - 7-30 days:    linear from 1.0 -> 0.85
 * - 30-60 days:   linear from 0.85 -> 0.65
 * - 60+ days:     0.65 (floor)
 */
function recencyMultiplier(createdAt: Date | undefined, now: Date): number {
  if (!createdAt) return 1;
  const ageMs = now.getTime() - createdAt.getTime();
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  if (ageDays <= 7) return 1.0;
  if (ageDays <= 30) return 1.0 - ((ageDays - 7) / 23) * 0.15;
  if (ageDays <= 60) return 0.85 - ((ageDays - 30) / 30) * 0.2;
  return 0.65;
}

function rankMissionsBySmartPriority(
  missions: Array<{
    id: string;
    type: string;
    title: string;
    description: string | null;
    explanation: string | null;
    difficulty: string | null;
    estimatedMinutes: number | null;
    priority: number;
    rationale: string | null;
    masteryScore: number | null;
    readinessStatus: string | null;
    status: string;
    targetDate: Date | null;
    createdAt?: Date;
    updatedAt?: Date;
    courseId: string;
    courseName: string;
    items: { id: string; type: string; title: string; isCompleted: boolean; sortOrder: number }[];
  }>,
  topicReadiness: Array<{
    topicName: string;
    masteryState: string;
    readinessScore: number;
    improvementTrend: number;
    practiceCount: number;
  }>
): RankedMission[] {
  const readinessMap = new Map(topicReadiness.map((t) => [t.topicName.toLowerCase(), t]));
  const now = new Date();

  return missions
    .map((m) => {
      let score = m.priority;
      let urgency: "critical" | "important" | "recommended" = "recommended";
      const reasons: string[] = [];
      const topicName = m.title.replace(/^(Fix|Practice|Learn|Retake Prep):\s*/i, "").toLowerCase();
      const readiness = readinessMap.get(topicName);

      // Misconceptions are always critical
      if (m.type === "MISCONCEPTION_CORRECTION") {
        score += 50;
        urgency = "critical";
        reasons.push("High confidence + wrong answers detected — this misconception will cause repeated errors");
      }

      // Deep gaps are important
      if (m.type === "GAP_FILL" && (m.masteryScore ?? 100) < 40) {
        score += 30;
        urgency = "critical";
        reasons.push(`Mastery at ${Math.round(m.masteryScore ?? 0)}% — foundational understanding needed`);
      } else if (m.type === "GAP_FILL") {
        urgency = "important";
        reasons.push(`Score of ${Math.round(m.masteryScore ?? 0)}% indicates gaps in understanding`);
      }

      // Retake prep is urgent if there's a retake deadline
      if (m.title.startsWith("Retake Prep:")) {
        score += 40;
        urgency = "critical";
        reasons.push("Targeted preparation for your upcoming retake");
      }

      // Boost missions with declining readiness
      if (readiness && readiness.improvementTrend < -0.1) {
        score += 20;
        reasons.push("This area is declining — needs attention now");
      }

      // Boost missions with very low practice count
      if (readiness && readiness.practiceCount < 3) {
        score += 10;
        reasons.push("Limited practice on this topic");
      }

      // Reduce score for missions partially done (let them finish first actually — boost)
      const completedItems = m.items.filter((i) => i.isCompleted).length;
      if (completedItems > 0 && completedItems < m.items.length) {
        score += 15;
        reasons.push("In progress — finish what you started");
      }

      // Prefer shorter missions for quick wins
      if ((m.estimatedMinutes ?? 30) <= 15) {
        score += 5;
      }

      // Recency decay — applied to the final score, not the bonuses.
      // Missions whose underlying signals are old get gently down-weighted
      // so fresher recommendations naturally rise to the top.
      const decay = recencyMultiplier(m.createdAt, now);
      score = score * decay;

      return {
        ...m,
        smartPriority: score,
        urgency,
        whyShown: reasons[0] || "Part of your personalized study plan",
      };
    })
    .sort((a, b) => b.smartPriority - a.smartPriority);
}

// ── Today's missions ──

function computeTodayMissions<T extends { status: string; targetDate: Date | null }>(
  allMissions: T[],
  todayStart: Date,
  tomorrowStart: Date
): T[] {
  return allMissions.filter((m) => {
    if (!m.targetDate) return m.status !== "COMPLETED";
    const d = new Date(m.targetDate);
    return (d >= todayStart && d < tomorrowStart) || (d < todayStart && m.status !== "COMPLETED");
  });
}

// ── Next action computation ──

function computeNextAction(
  rankedMissions: RankedMission[],
  plans: Array<{ course: { id: string; code: string; title: string }; assessmentContext: unknown }>
): NextAction | null {
  if (rankedMissions.length === 0) return null;

  const top = rankedMissions[0];
  const typeMap: Record<string, NextAction["type"]> = {
    MISCONCEPTION_CORRECTION: "misconception",
    GAP_FILL: "gap",
    PRACTICE_DRILL: "practice",
  };

  return {
    type: top.title.startsWith("Retake Prep:") ? "retake_prep" : typeMap[top.type] ?? "review",
    title: top.title,
    reason: top.whyShown,
    estimatedMinutes: top.estimatedMinutes ?? 20,
    missionId: top.id,
    courseId: top.courseId,
    courseName: top.courseName,
    urgency: top.urgency,
    masteryScore: top.masteryScore,
  };
}

// ── Today's focus ──

interface MissionWithMeta {
  id: string;
  type: string;
  title: string;
  description: string | null;
  explanation: string | null;
  difficulty: string | null;
  estimatedMinutes: number | null;
  priority: number;
  rationale: string | null;
  masteryScore: number | null;
  readinessStatus: string | null;
  status: string;
  targetDate: Date | null;
  courseId: string;
  courseName: string;
  items: { id: string; type: string; title: string; isCompleted: boolean; sortOrder: number }[];
}

function computeTodayFocus(
  todayMissions: MissionWithMeta[],
  rankedMissions: RankedMission[]
): TodayFocus {
  const DAILY_LIMIT = 4;
  const todayIncomplete = todayMissions.filter((m) => m.status !== "COMPLETED");

  let focus: SmartMission[];
  if (todayIncomplete.length > 0) {
    focus = todayIncomplete.slice(0, DAILY_LIMIT).map((m) => {
      const ranked = rankedMissions.find((r) => r.id === m.id);
      return {
        id: m.id,
        type: m.type,
        title: m.title,
        description: m.description,
        explanation: m.explanation,
        sourceAttribution: null,
        difficulty: m.difficulty,
        estimatedMinutes: m.estimatedMinutes,
        priority: m.priority,
        rationale: m.rationale,
        practiceQuestions: null,
        readinessStatus: m.readinessStatus,
        masteryScore: m.masteryScore,
        status: m.status,
        targetDate: m.targetDate?.toISOString() ?? null,
        items: m.items,
        urgency: ranked?.urgency ?? "recommended",
        whyShown: ranked?.whyShown ?? "Scheduled for today",
      };
    });
  } else {
    focus = rankedMissions.slice(0, DAILY_LIMIT).map((m) => ({
      id: m.id,
      type: m.type,
      title: m.title,
      description: m.description,
      explanation: m.explanation,
      sourceAttribution: null,
      difficulty: m.difficulty,
      estimatedMinutes: m.estimatedMinutes,
      priority: m.priority,
      rationale: m.rationale,
      practiceQuestions: null,
      readinessStatus: m.readinessStatus,
      masteryScore: m.masteryScore,
      status: m.status,
      targetDate: m.targetDate?.toISOString() ?? null,
      items: m.items,
      urgency: m.urgency,
      whyShown: m.whyShown,
    }));
  }

  const estimatedMinutes = focus.reduce((s, m) => s + (m.estimatedMinutes ?? 20), 0);
  const completedCount = todayMissions.filter((m) => m.status === "COMPLETED").length;

  return {
    missions: focus,
    estimatedMinutes,
    completedCount,
    totalCount: todayMissions.length,
  };
}

// ── Quick study ──

function computeQuickStudy(
  rankedMissions: RankedMission[],
  topicReadiness: Array<{ topicName: string; masteryState: string; readinessScore: number; practiceCount: number }>
): QuickStudySuggestion[] {
  const suggestions: QuickStudySuggestion[] = [];

  const quickMissions = rankedMissions
    .filter((m) => (m.estimatedMinutes ?? 30) <= 20 && m.status !== "COMPLETED")
    .slice(0, 2);

  for (const m of quickMissions) {
    const topicName = m.title.replace(/^(Fix|Practice|Learn|Retake Prep):\s*/i, "");
    suggestions.push({
      title: `Quick practice: ${topicName}`,
      description: m.whyShown,
      type: "practice_drill",
      estimatedMinutes: m.estimatedMinutes ?? 15,
      reason: m.whyShown,
      courseId: m.courseId,
      topicName,
      missionId: m.id,
    });
  }

  const weakTopics = topicReadiness
    .filter((t) => t.masteryState === "LEARNING" || t.masteryState === "UNSTABLE")
    .slice(0, 2);

  for (const topic of weakTopics) {
    if (!suggestions.find((s) => s.topicName?.toLowerCase() === topic.topicName.toLowerCase())) {
      suggestions.push({
        title: `Micro-lesson: ${topic.topicName}`,
        description: `${topic.masteryState === "UNSTABLE" ? "Reinforce" : "Learn"} through a short focused lesson`,
        type: "micro_lesson",
        estimatedMinutes: 5,
        reason: topic.masteryState === "UNSTABLE"
          ? "You get this right but aren't confident — a quick review will lock it in"
          : "Building foundational understanding with a focused lesson",
        courseId: "",
        topicName: topic.topicName,
        missionId: null,
      });
    }
  }

  return suggestions.slice(0, 4);
}

// ── Weak areas ──

function computeWeakAreas(
  rankedMissions: RankedMission[],
  topicReadiness: Array<{
    topicName: string;
    masteryState: string;
    readinessScore: number;
    improvementTrend: number;
    calibrationScore: number;
    practiceCount: number;
  }>
): WeakAreaInsight[] {
  const readinessMap = new Map(topicReadiness.map((t) => [t.topicName.toLowerCase(), t]));

  return rankedMissions
    .filter((m) => m.type !== "PRACTICE_DRILL" || (m.masteryScore ?? 100) < 70)
    .slice(0, 8)
    .map((m) => {
      const topicName = m.title.replace(/^(Fix|Practice|Learn|Retake Prep):\s*/i, "");
      const readiness = readinessMap.get(topicName.toLowerCase());

      let trend: WeakAreaInsight["trend"] = "new";
      if (readiness) {
        trend = readiness.improvementTrend > 0.05 ? "improving" : readiness.improvementTrend < -0.05 ? "declining" : "stagnant";
      }

      let confidenceSignal: string | null = null;
      if (m.type === "MISCONCEPTION_CORRECTION") {
        confidenceSignal = "Overconfident — you thought you knew this but got it wrong";
      } else if (readiness && readiness.calibrationScore < 0.3 && readiness.practiceCount > 2) {
        confidenceSignal = "Your confidence doesn't match your accuracy on this topic";
      }

      const typeMap: Record<string, WeakAreaInsight["type"]> = {
        MISCONCEPTION_CORRECTION: "misconception",
        GAP_FILL: "gap",
        PRACTICE_DRILL: "unstable",
      };

      return {
        name: topicName,
        score: m.masteryScore ?? 0,
        type: typeMap[m.type] ?? "gap",
        reason: m.whyShown,
        missionId: m.id,
        courseId: m.courseId,
        trend,
        urgency: m.urgency,
        confidenceSignal,
        estimatedMinutes: m.estimatedMinutes ?? 20,
      };
    });
}

// ── Progress data ──

function computeProgressData(
  allMissions: Array<{ status: string; targetDate: Date | null; title: string; completedAt?: Date | null; [key: string]: unknown }>,
  recentXpEvents: Array<{ amount: number; reason: string; createdAt: Date }>,
  recentBadges: Array<{ unlockedAt: Date; badge: { name: string; description: string } }>,
  completedMissions: Array<{ title: string; completedAt?: Date | null; [key: string]: unknown }>,
  streakDays: number,
  topicReadiness: Array<{ improvementTrend: number }>
): ProgressData {
  const avgTrend = topicReadiness.length > 0
    ? topicReadiness.reduce((s, t) => s + t.improvementTrend, 0) / topicReadiness.length
    : 0;

  const overallTrend: ProgressData["overallTrend"] =
    avgTrend > 0.03 ? "improving" : avgTrend < -0.03 ? "declining" : "stable";

  const recentWins: RecentWin[] = [];

  const recentCompleted = completedMissions
    .filter((m) => m.completedAt)
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime())
    .slice(0, 3);

  for (const m of recentCompleted) {
    recentWins.push({
      title: (m.title as string).replace(/^(Fix|Practice|Learn|Retake Prep):\s*/i, ""),
      description: `Completed ${(m.title as string).startsWith("Fix:") ? "misconception correction" : (m.title as string).startsWith("Practice:") ? "practice drill" : "gap fill"}`,
      date: m.completedAt!.toISOString(),
      type: "mission_completed",
    });
  }

  for (const b of recentBadges.slice(0, 2)) {
    recentWins.push({
      title: b.badge.name,
      description: b.badge.description,
      date: b.unlockedAt.toISOString(),
      type: "badge_earned",
    });
  }

  recentWins.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const now = new Date();
  const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const todayDayIndex = (now.getDay() + 6) % 7;

  const weeklyActivity: DayActivity[] = dayNames.map((label, i) => {
    const dayMissions = allMissions.filter((m) => {
      if (!m.targetDate) return false;
      const d = new Date(m.targetDate);
      return (d.getDay() + 6) % 7 === i;
    });
    return {
      label,
      completed: dayMissions.filter((m) => m.status === "COMPLETED").length,
      total: dayMissions.length,
      isToday: i === todayDayIndex,
    };
  });

  const missionsCompletedThisWeek = completedMissions.filter((m) => {
    if (!m.completedAt) return false;
    const weekAgo = new Date(now);
    weekAgo.setDate(weekAgo.getDate() - 7);
    return new Date(m.completedAt) >= weekAgo;
  }).length;

  const weeklyXp = recentXpEvents.reduce((s, e) => s + e.amount, 0);
  const improvementVelocity = avgTrend * 100;

  let streakMessage = "";
  if (streakDays >= 7) {
    streakMessage = `${streakDays}-day streak! Incredible consistency.`;
  } else if (streakDays >= 3) {
    streakMessage = `${streakDays}-day streak — keep the momentum going.`;
  } else if (streakDays === 1) {
    streakMessage = "You studied yesterday. Come back today to build your streak.";
  } else {
    streakMessage = "Start a study streak today.";
  }

  return {
    overallTrend,
    improvementVelocity,
    recentWins: recentWins.slice(0, 5),
    weeklyActivity,
    missionsCompletedThisWeek,
    streakMessage,
  };
}

// ── Confidence insights ──

function computeConfidenceInsights(
  calibration: { score: number; totalResponses: number; wellCalibrated: number; overconfident: number; underconfident: number } | null,
  topicReadiness: Array<{ topicName: string; masteryState: string; calibrationScore: number; practiceCount: number }>
): ConfidenceInsights | null {
  if (!calibration || calibration.totalResponses < 5) return null;

  const overconfidentTopics = topicReadiness
    .filter((t) => t.calibrationScore < 0.3 && t.practiceCount >= 3 && t.masteryState !== "MASTERED")
    .map((t) => t.topicName)
    .slice(0, 3);

  const underconfidentTopics = topicReadiness
    .filter((t) => t.calibrationScore > 0.8 && t.masteryState === "STRONG")
    .map((t) => t.topicName)
    .slice(0, 3);

  let message: string;
  let recommendation: string;

  if (calibration.overconfident > calibration.wellCalibrated) {
    message = "You tend to feel confident even on topics where you're making mistakes. This is common and fixable.";
    recommendation = "Before answering, ask yourself: 'Can I explain why this is correct?' If not, lower your confidence rating.";
  } else if (calibration.underconfident > calibration.wellCalibrated) {
    message = "You're doing better than you think! Your accuracy is higher than your confidence suggests.";
    recommendation = "Trust your preparation more. When you've studied a topic, allow yourself to feel confident.";
  } else {
    message = "Your confidence matches your knowledge well. This self-awareness is a major advantage.";
    recommendation = "Keep using confidence ratings honestly — it helps MasterAlp personalize your study plan.";
  }

  return {
    calibrationScore: calibration.score,
    totalResponses: calibration.totalResponses,
    overconfidentTopics,
    underconfidentTopics,
    wellCalibratedCount: calibration.wellCalibrated,
    message,
    recommendation,
  };
}

// ── Mission enrichment ──

function enrichMission(
  mission: {
    id: string;
    type: string;
    title: string;
    description: string | null;
    explanation: string | null;
    sourceAttribution: unknown;
    difficulty: string | null;
    estimatedMinutes: number | null;
    priority: number;
    rationale: string | null;
    practiceQuestions: unknown;
    readinessStatus: string | null;
    masteryScore: number | null;
    status: string;
    targetDate: Date | null;
    items: { id: string; type: string; title: string; isCompleted: boolean; sortOrder: number }[];
  },
  topicReadiness: Array<{ topicName: string; improvementTrend: number; masteryState: string }>
): SmartMission {
  const topicName = mission.title.replace(/^(Fix|Practice|Learn|Retake Prep):\s*/i, "").toLowerCase();
  const readiness = topicReadiness.find((t) => t.topicName.toLowerCase() === topicName);

  let urgency: SmartMission["urgency"] = "recommended";
  let whyShown = "Part of your personalized study plan";

  if (mission.type === "MISCONCEPTION_CORRECTION") {
    urgency = "critical";
    whyShown = "You answered with high confidence but got it wrong — this misconception needs correction";
  } else if (mission.type === "GAP_FILL" && (mission.masteryScore ?? 100) < 40) {
    urgency = "critical";
    whyShown = `Mastery at ${Math.round(mission.masteryScore ?? 0)}% — foundational understanding needed`;
  } else if (mission.type === "GAP_FILL") {
    urgency = "important";
    whyShown = `Your score of ${Math.round(mission.masteryScore ?? 0)}% indicates gaps that need focused study`;
  } else if (mission.type === "PRACTICE_DRILL") {
    urgency = "recommended";
    whyShown = readiness?.masteryState === "UNSTABLE"
      ? "You know this but aren't confident — practice builds fluency"
      : "Strengthen your understanding through targeted practice";
  }

  if (mission.title.startsWith("Retake Prep:")) {
    urgency = "critical";
    whyShown = "Targeted preparation for your upcoming retake";
  }

  if (readiness && readiness.improvementTrend < -0.1) {
    whyShown += " (declining — needs attention)";
  }

  return {
    id: mission.id,
    type: mission.type,
    title: mission.title,
    description: mission.description,
    explanation: mission.explanation,
    sourceAttribution: mission.sourceAttribution as Record<string, unknown>[] | null,
    difficulty: mission.difficulty,
    estimatedMinutes: mission.estimatedMinutes,
    priority: mission.priority,
    rationale: mission.rationale,
    practiceQuestions: mission.practiceQuestions as Record<string, unknown>[] | null,
    readinessStatus: mission.readinessStatus,
    masteryScore: mission.masteryScore,
    status: mission.status,
    targetDate: mission.targetDate?.toISOString() ?? null,
    items: mission.items,
    urgency,
    whyShown,
  };
}

// ── Personalized copy ──

function buildGreeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function buildStatusMessage(
  metrics: StudyMetrics,
  planCount: number,
  incompleteMissions: number,
  trend: ProgressData["overallTrend"]
): string {
  if (planCount === 0) {
    return "Complete an assessment to get your personalized study plan.";
  }

  if (incompleteMissions === 0) {
    return "You've completed all your study missions. Great work! Take an assessment to get new recommendations.";
  }

  if (trend === "improving") {
    return `You're making real progress. ${incompleteMissions} topic${incompleteMissions !== 1 ? "s" : ""} left to work through.`;
  }

  if (trend === "declining") {
    return `Some areas need attention. Focus on the critical items below to get back on track.`;
  }

  if (metrics.completedToday > 0) {
    return `You've already completed ${metrics.completedToday} topic${metrics.completedToday !== 1 ? "s" : ""} today. Keep going.`;
  }

  return `${incompleteMissions} topic${incompleteMissions !== 1 ? "s" : ""} ready for you. Start with the top priority below.`;
}
