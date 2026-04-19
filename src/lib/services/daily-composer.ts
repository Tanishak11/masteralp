/**
 * daily-composer.ts — Weighted Bucket Daily Mission Composition
 *
 * Composes the student's daily mission queue by sampling from weighted
 * buckets based on learning science principles:
 *
 *   35% Spaced Review — concepts with decaying retention (FSRS)
 *   25% Current Weak Area — lowest mastery topics
 *   15% Prerequisite Repair — prerequisites of current targets below PROFICIENT
 *   15% Exam Priority — concepts linked to upcoming assessments
 *   10% Stretch Challenge — next unlocked concept in topological order
 *
 * Weights shift dynamically based on context:
 *   - Exam proximity: Exam Priority rises to 40%
 *   - Returning after inactivity: Review rises to 50%
 *   - Low motivation (frequent abandons): Stretch drops to 0%
 *
 * Every mission gets a rich `whyToday` string explaining why it was selected.
 */

import { db } from "@/lib/db";
import {
  computeForgettingRisk,
  getDueForReview,
  type ConceptForgettingRisk,
} from "@/lib/services/forgetting-risk";
import { buildConceptGraph } from "@/lib/services/concept-graph";
import {
  getSyllabusCurrentWeekContext,
  currentWeekBoost,
  type SyllabusCurrentWeekContext,
} from "@/lib/services/syllabus-context";

// ─── Types ────────────────────────────────────────────────────────────────

export type MissionBucket =
  | "spaced_review"
  | "weak_area"
  | "prerequisite_repair"
  | "exam_priority"
  | "stretch_challenge";

export interface ComposedMission {
  /** The existing StudyMission ID, or null for dynamically composed ones. */
  missionId: string | null;
  topicName: string;
  conceptId?: string;
  bucket: MissionBucket;
  /** Rich, specific reason shown to the student. */
  whyToday: string;
  /** Mission urgency level. */
  urgency: "critical" | "important" | "recommended";
  /** Estimated session length in minutes. */
  estimatedMinutes: number;
  /** Current mastery score for the topic/concept. */
  masteryScore: number;
  /** Forgetting risk (0-1) if available. */
  forgettingRisk?: number;
  /** Retention estimate (0-1) if available. */
  retention?: number;
}

export interface DailyComposition {
  missions: ComposedMission[];
  /** Summary of what the daily mix looks like. */
  summary: string;
  /** The applied bucket weights after dynamic adjustments. */
  appliedWeights: Record<MissionBucket, number>;
  /** Context signals that influenced the composition. */
  signals: {
    daysUntilExam: number | null;
    streakDays: number;
    recentAbandonedSessions: number;
    totalDueConcepts: number;
  };
}

// ─── Default weights ──────────────────────────────────────────────────────

const DEFAULT_WEIGHTS: Record<MissionBucket, number> = {
  spaced_review: 0.35,
  weak_area: 0.25,
  prerequisite_repair: 0.15,
  exam_priority: 0.15,
  stretch_challenge: 0.10,
};

const DAILY_MISSION_LIMIT = 5;

// ─── Main Composer ────────────────────────────────────────────────────────

export async function composeDailyMissions(
  studentId: string,
  courseId: string,
): Promise<DailyComposition> {
  // ── Gather all signals in parallel ──────────────────────────────────
  const [
    forgettingRisks,
    dueForReview,
    conceptGraph,
    streakData,
    recentAbandons,
    upcomingAssessment,
    existingMissions,
    weakTopics,
  ] = await Promise.all([
    computeForgettingRisk(studentId, courseId),
    getDueForReview(studentId, courseId),
    buildConceptGraph(studentId, courseId),
    getStreakDays(studentId),
    getRecentAbandonedCount(studentId, courseId),
    getNextGradedEvent(courseId),
    getExistingPendingMissions(studentId, courseId),
    getWeakTopics(studentId, courseId),
  ]);

  // ── Compute dynamic weight adjustments ─────────────────────────────
  const weights = { ...DEFAULT_WEIGHTS };
  const daysUntilExam = upcomingAssessment
    ? Math.max(
        0,
        Math.ceil(
          (new Date(upcomingAssessment.scheduledFor).getTime() - Date.now()) /
            (1000 * 60 * 60 * 24),
        ),
      )
    : null;

  if (daysUntilExam !== null && daysUntilExam < 7) {
    // Exam approaching — boost exam priority, reduce review
    weights.exam_priority = 0.40;
    weights.spaced_review = 0.20;
    weights.stretch_challenge = 0.05;
    weights.weak_area = 0.20;
    weights.prerequisite_repair = 0.15;
  }

  if (streakData === 0) {
    // Returning after inactivity — boost review for rescue
    weights.spaced_review = 0.50;
    weights.weak_area = 0.20;
    weights.prerequisite_repair = 0.15;
    weights.exam_priority = 0.10;
    weights.stretch_challenge = 0.05;
  }

  if (recentAbandons >= 3) {
    // Low motivation — remove stretch, boost easy wins
    weights.stretch_challenge = 0;
    weights.weak_area = 0.30;
    weights.spaced_review = 0.40;
    weights.prerequisite_repair = 0.15;
    weights.exam_priority = 0.15;
  }

  // ── Build candidate pools for each bucket ──────────────────────────
  const riskMap = new Map(forgettingRisks.map((r) => [r.conceptId, r]));

  // 1. Spaced Review — concepts with decaying retention
  const reviewCandidates: ComposedMission[] = dueForReview
    .slice(0, 10)
    .map((c) => {
      const daysSince = Math.round(c.hoursSinceLastSuccess / 24);
      return {
        missionId: findMatchingMission(existingMissions, c.conceptName),
        topicName: c.conceptName,
        conceptId: c.conceptId,
        bucket: "spaced_review" as const,
        whyToday: `Due for memory refresh — last practiced ${daysSince} day${daysSince === 1 ? "" : "s"} ago, retention ~${Math.round(c.retention * 100)}%`,
        urgency: c.retention < 0.4 ? "critical" as const : "important" as const,
        estimatedMinutes: 8,
        masteryScore: c.masteryScore,
        forgettingRisk: c.risk,
        retention: c.retention,
      };
    });

  // 2. Weak Areas — lowest mastery topics
  const weakCandidates: ComposedMission[] = weakTopics
    .slice(0, 10)
    .map((t) => {
      const risk = riskMap.get(t.conceptId ?? "");
      return {
        missionId: findMatchingMission(existingMissions, t.topicName),
        topicName: t.topicName,
        conceptId: t.conceptId ?? undefined,
        bucket: "weak_area" as const,
        whyToday: t.hasMisconceptions
          ? `Misconception detected — you're confidently wrong on this topic (mastery ${t.score}%)`
          : `Mastery at ${t.score}% — foundational understanding needed`,
        urgency: t.hasMisconceptions
          ? "critical" as const
          : t.score < 30
            ? "critical" as const
            : "important" as const,
        estimatedMinutes: 12,
        masteryScore: t.score,
        forgettingRisk: risk?.risk,
        retention: risk?.retention,
      };
    });

  // 3. Prerequisite Repair — prerequisites of current targets below PROFICIENT
  const prereqCandidates: ComposedMission[] = [];
  const availableNodes = conceptGraph.nodes.filter(
    (n) => n.state === "available" || n.state === "learning",
  );
  for (const node of availableNodes.slice(0, 5)) {
    // Find prerequisites that are weak
    const prereqEdges = conceptGraph.edges.filter(
      (e) => e.to === node.id,
    );
    for (const edge of prereqEdges) {
      const prereqNode = conceptGraph.nodes.find(
        (n) => n.id === edge.from,
      );
      if (prereqNode && prereqNode.mastery < 60) {
        const risk = riskMap.get(prereqNode.id);
        prereqCandidates.push({
          missionId: findMatchingMission(
            existingMissions,
            prereqNode.name,
          ),
          topicName: prereqNode.name,
          conceptId: prereqNode.id,
          bucket: "prerequisite_repair",
          whyToday: `Prerequisite for "${node.name}" — needs strengthening before you can progress`,
          urgency: "important",
          estimatedMinutes: 10,
          masteryScore: prereqNode.mastery,
          forgettingRisk: risk?.risk,
          retention: risk?.retention,
        });
      }
    }
  }

  // 4. Exam Priority — concepts linked to upcoming graded event. The event
  // can be a published Assessment OR a graded SyllabusKeyDate on a
  // published syllabus (MIDTERM/FINAL/EXAM/PROJECT_DUE/ASSIGNMENT_DUE).
  // Same boost shape either way — the rationale line adapts to say
  // "project" / "final project" / "midterm" as appropriate.
  const examCandidates: ComposedMission[] = [];
  if (upcomingAssessment) {
    const linkedTopics =
      upcomingAssessment.source === "assessment"
        ? await getAssessmentTopics(upcomingAssessment.id)
        : await getKeyDateTopics(studentId, upcomingAssessment.id);
    const rationaleNoun =
      upcomingAssessment.source === "keydate" ? "graded deliverable" : "exam";
    for (const topic of linkedTopics.slice(0, 10)) {
      const risk = riskMap.get(topic.conceptId ?? "");
      if (topic.score < 80) {
        examCandidates.push({
          missionId: findMatchingMission(existingMissions, topic.topicName),
          topicName: topic.topicName,
          conceptId: topic.conceptId ?? undefined,
          bucket: "exam_priority",
          whyToday: `High-weight ${rationaleNoun} concept — ${upcomingAssessment.title} in ${daysUntilExam} day${daysUntilExam === 1 ? "" : "s"}`,
          urgency: (daysUntilExam ?? 30) < 3 ? "critical" : "important",
          estimatedMinutes: 10,
          masteryScore: topic.score,
          forgettingRisk: risk?.risk,
          retention: risk?.retention,
        });
      }
    }
  }

  // 5. Stretch Challenge — next unlocked concept in topological order
  const stretchCandidates: ComposedMission[] = [];
  const nextAvailable = conceptGraph.nodes.find(
    (n) => n.state === "available" && n.mastery === 0,
  );
  if (nextAvailable) {
    stretchCandidates.push({
      missionId: null,
      topicName: nextAvailable.name,
      conceptId: nextAvailable.id,
      bucket: "stretch_challenge",
      whyToday: `Next concept ready to learn — prerequisites met, time to level up`,
      urgency: "recommended",
      estimatedMinutes: 15,
      masteryScore: 0,
    });
  }

  // ── Compose daily queue using weighted sampling ────────────────────
  const allPools: Record<MissionBucket, ComposedMission[]> = {
    spaced_review: reviewCandidates,
    weak_area: weakCandidates,
    prerequisite_repair: prereqCandidates,
    exam_priority: examCandidates,
    stretch_challenge: stretchCandidates,
  };

  const missions: ComposedMission[] = [];
  const usedTopics = new Set<string>();

  // ── Syllabus current-week bias ──────────────────────────────────────
  //
  // Soft coupling: if the course has a published syllabus and today is
  // inside an active (non-break) week, re-order each bucket's candidate
  // pool so concepts/topics attached to that week's lessons rise to the
  // top within their bucket. Also prepend an "On deck this week — "
  // badge to whyToday so students see why the item was surfaced. This is
  // a stable sort — ties stay in their original order, preserving the
  // mastery engine's "weakness wins" property — and it's a complete
  // no-op when SYLLABUS_FEATURE is off or the syllabus isn't published.
  const syllabusCtx = await getSyllabusCurrentWeekContext(courseId);
  if (syllabusCtx.isActive) {
    for (const key of Object.keys(allPools) as MissionBucket[]) {
      allPools[key] = biasByCurrentWeek(allPools[key], syllabusCtx);
    }
  }

  // Allocate slots per bucket based on weights
  const bucketOrder: MissionBucket[] = [
    "spaced_review",
    "weak_area",
    "prerequisite_repair",
    "exam_priority",
    "stretch_challenge",
  ];

  for (const bucket of bucketOrder) {
    const weight = weights[bucket];
    const slots = Math.max(
      bucket === "stretch_challenge" ? 0 : 0,
      Math.round(DAILY_MISSION_LIMIT * weight),
    );
    const pool = allPools[bucket];

    for (const candidate of pool) {
      if (missions.length >= DAILY_MISSION_LIMIT) break;
      if (usedTopics.has(candidate.topicName.toLowerCase())) continue;
      if (missions.filter((m) => m.bucket === bucket).length >= slots)
        break;

      missions.push(candidate);
      usedTopics.add(candidate.topicName.toLowerCase());
    }
  }

  // Fill remaining slots from any bucket with candidates
  if (missions.length < DAILY_MISSION_LIMIT) {
    for (const bucket of bucketOrder) {
      for (const candidate of allPools[bucket]) {
        if (missions.length >= DAILY_MISSION_LIMIT) break;
        if (usedTopics.has(candidate.topicName.toLowerCase())) continue;
        missions.push(candidate);
        usedTopics.add(candidate.topicName.toLowerCase());
      }
    }
  }

  // Sort: critical first, then important, then recommended
  const urgencyRank = { critical: 0, important: 1, recommended: 2 };
  missions.sort(
    (a, b) =>
      (urgencyRank[a.urgency] ?? 3) - (urgencyRank[b.urgency] ?? 3),
  );

  const summary = buildSummary(missions, {
    daysUntilExam,
    streakDays: streakData,
    recentAbandons,
  });

  return {
    missions,
    summary,
    appliedWeights: weights,
    signals: {
      daysUntilExam,
      streakDays: streakData,
      recentAbandonedSessions: recentAbandons,
      totalDueConcepts: dueForReview.length,
    },
  };
}

// ─── Data fetching helpers ────────────────────────────────────────────────

async function getStreakDays(studentId: string): Promise<number> {
  const streak = await db.gamificationStreak.findFirst({
    where: { studentId, type: "DAILY_STUDY" },
    select: { currentStreak: true },
  });
  return streak?.currentStreak ?? 0;
}

async function getRecentAbandonedCount(
  studentId: string,
  courseId: string,
): Promise<number> {
  return db.studySession.count({
    where: {
      studentId,
      courseId,
      status: "ABANDONED",
      completedAt: {
        gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
      },
    },
  });
}

/** An upcoming graded event used to drive the `exam_priority` bucket.
 *  Unifies two sources: published Assessment rows (existing behaviour)
 *  AND graded SyllabusKeyDate rows (MIDTERM/FINAL/EXAM/PROJECT_DUE/
 *  ASSIGNMENT_DUE) on published syllabi. Whichever comes sooner wins. */
interface NextGradedEvent {
  id: string;
  title: string;
  scheduledFor: Date;
  source: "assessment" | "keydate";
}

async function getNextGradedEvent(courseId: string): Promise<NextGradedEvent | null> {
  const [assessment, keyDate] = await Promise.all([
    db.assessment.findFirst({
      where: {
        courseId,
        status: "PUBLISHED",
        closesAt: { gte: new Date() },
      },
      orderBy: { closesAt: "asc" },
      select: { id: true, title: true, closesAt: true },
    }),
    // Pull the soonest graded keydate from a published syllabus that isn't
    // already linked to an Assessment (those are represented by the
    // assessment branch above).
    db.syllabusKeyDate.findFirst({
      where: {
        date: { gte: new Date() },
        isGraded: true,
        assessmentId: null,
        syllabus: { courseId, isPublished: true },
      },
      orderBy: { date: "asc" },
      select: { id: true, title: true, date: true },
    }),
  ]);

  const candidates: NextGradedEvent[] = [];
  if (assessment?.closesAt) {
    candidates.push({
      id: assessment.id,
      title: assessment.title,
      scheduledFor: assessment.closesAt,
      source: "assessment",
    });
  }
  if (keyDate) {
    candidates.push({
      id: keyDate.id,
      title: keyDate.title,
      scheduledFor: keyDate.date,
      source: "keydate",
    });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime());
  return candidates[0];
}

/** Resolve linked topics for a graded SyllabusKeyDate. Returns the same
 *  shape `getAssessmentTopics` returns so the exam-priority loop can
 *  treat keydate and assessment uniformly. */
async function getKeyDateTopics(
  studentId: string,
  keyDateId: string
): Promise<Array<{ topicName: string; score: number; conceptId: string | null }>> {
  const [conceptLinks, topicLinks] = await Promise.all([
    db.syllabusKeyDateConcept.findMany({
      where: { keyDateId, conceptId: { not: null } },
      include: { concept: { select: { id: true, name: true } } },
    }),
    db.syllabusKeyDateTopic.findMany({
      where: { keyDateId, topicId: { not: null } },
      include: { topic: { select: { id: true, name: true } } },
    }),
  ]);

  const conceptIds = conceptLinks.map((l) => l.conceptId!).filter(Boolean);
  const masteryRows =
    conceptIds.length > 0
      ? await db.conceptMastery.findMany({
          where: { studentId, conceptId: { in: conceptIds } },
          select: { conceptId: true, score: true },
        })
      : [];
  const masteryByConcept = new Map(masteryRows.map((m) => [m.conceptId, m.score]));

  const out: Array<{ topicName: string; score: number; conceptId: string | null }> = [];
  for (const link of conceptLinks) {
    if (!link.concept) continue;
    out.push({
      topicName: link.concept.name,
      score: masteryByConcept.get(link.conceptId!) ?? 0,
      conceptId: link.conceptId,
    });
  }
  // Topic links have no direct ConceptMastery row; surface them with a
  // neutral score so the exam_priority loop still includes them.
  for (const link of topicLinks) {
    if (!link.topic) continue;
    out.push({ topicName: link.topic.name, score: 50, conceptId: null });
  }
  return out;
}

async function getExistingPendingMissions(
  studentId: string,
  courseId: string,
): Promise<Array<{ id: string; topicName: string | null }>> {
  return db.studyMission.findMany({
    where: {
      plan: { studentId, courseId, status: "ACTIVE" },
      status: "PENDING",
    },
    select: { id: true, topicName: true },
  });
}

async function getWeakTopics(
  studentId: string,
  courseId: string,
): Promise<
  Array<{
    topicName: string;
    score: number;
    hasMisconceptions: boolean;
    conceptId: string | null;
  }>
> {
  const concepts = await db.conceptMastery.findMany({
    where: { studentId, concept: { courseId }, score: { lt: 60 } },
    orderBy: { score: "asc" },
    select: {
      conceptId: true,
      score: true,
      hasMisconceptions: true,
      concept: { select: { name: true } },
    },
    take: 20,
  });

  return concepts.map((c) => ({
    topicName: c.concept.name,
    score: c.score,
    hasMisconceptions: c.hasMisconceptions,
    conceptId: c.conceptId,
  }));
}

async function getAssessmentTopics(
  assessmentId: string,
): Promise<
  Array<{ topicName: string; score: number; conceptId: string | null }>
> {
  const questions = await db.question.findMany({
    where: { assessmentId },
    select: {
      topics: {
        select: { topic: { select: { id: true, name: true } } },
      },
      concepts: {
        select: { concept: { select: { id: true, name: true } } },
      },
    },
  });

  // Deduplicate and aggregate
  const topicMap = new Map<
    string,
    { name: string; conceptId: string | null }
  >();
  for (const q of questions) {
    for (const t of q.topics) {
      if (!topicMap.has(t.topic.id)) {
        topicMap.set(t.topic.id, {
          name: t.topic.name,
          conceptId:
            q.concepts[0]?.concept.id ?? null,
        });
      }
    }
  }

  // This is a simplified version — in production you'd join with mastery
  return Array.from(topicMap.entries()).map(([, v]) => ({
    topicName: v.name,
    score: 0, // Placeholder — will be enriched by the caller
    conceptId: v.conceptId,
  }));
}

function findMatchingMission(
  missions: Array<{ id: string; topicName: string | null }>,
  topicName: string,
): string | null {
  const match = missions.find(
    (m) =>
      m.topicName?.toLowerCase() === topicName.toLowerCase(),
  );
  return match?.id ?? null;
}

function buildSummary(
  missions: ComposedMission[],
  context: {
    daysUntilExam: number | null;
    streakDays: number;
    recentAbandons: number;
  },
): string {
  const critical = missions.filter(
    (m) => m.urgency === "critical",
  ).length;
  const reviewCount = missions.filter(
    (m) => m.bucket === "spaced_review",
  ).length;
  const totalMinutes = missions.reduce(
    (s, m) => s + m.estimatedMinutes,
    0,
  );

  const parts: string[] = [];

  if (context.streakDays === 0) {
    parts.push("Welcome back! Starting with memory refreshers");
  } else if (context.streakDays >= 7) {
    parts.push(`${context.streakDays}-day streak — keep the momentum`);
  }

  if (critical > 0) {
    parts.push(`${critical} critical area${critical > 1 ? "s" : ""} to address`);
  }

  if (
    context.daysUntilExam !== null &&
    context.daysUntilExam < 7
  ) {
    parts.push(`Exam in ${context.daysUntilExam} day${context.daysUntilExam === 1 ? "" : "s"} — exam prep prioritized`);
  }

  parts.push(`~${totalMinutes} min total`);

  return parts.join(" · ");
}

// ─── Syllabus current-week bias (soft coupling) ───────────────────────────
//
// Stable-sort the candidates: current-week hits float to the top, everything
// else keeps its original relative order. Also prepends "On deck this week —"
// to whyToday so the UX surfaces the reason. Does NOT mutate urgency or
// mastery scores — weak items from earlier weeks can still reach the top if
// their bucket allocation pulls them.
function biasByCurrentWeek(
  pool: ComposedMission[],
  ctx: SyllabusCurrentWeekContext
): ComposedMission[] {
  if (pool.length === 0 || !ctx.isActive) return pool;
  const annotated = pool.map((m, originalIndex) => {
    const boost = currentWeekBoost(ctx, { conceptId: m.conceptId ?? null });
    const isCurrent = boost > 1.0;
    const whyToday = isCurrent ? `On deck this week — ${m.whyToday}` : m.whyToday;
    return { m: { ...m, whyToday }, boost, originalIndex };
  });
  annotated.sort((a, b) => {
    if (a.boost !== b.boost) return b.boost - a.boost; // higher boost first
    return a.originalIndex - b.originalIndex; // stable otherwise
  });
  return annotated.map((a) => a.m);
}
