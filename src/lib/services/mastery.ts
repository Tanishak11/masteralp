import { db } from "@/lib/db";
import {
  CONFIDENCE_WEIGHTS,
  masteryLevelFromScore,
  type ConceptResponse,
  type MasteryScore,
  type MasterySnapshot,
} from "@/lib/types/mastery";
import { logEvent } from "@/lib/services/events";
import {
  updateStability,
  estimateInitialStability,
  computeRetention,
} from "@/lib/services/forgetting-risk";
import { invalidatePathPlanCache } from "@/lib/agents/path-planner-runner";
import {
  readKnowledgeState,
  safeUpdateKnowledgeState,
} from "@/lib/services/knowledge-state";
import { DEFAULT_BKT_PARAMS } from "@/lib/services/bkt";
import { safePushAlpScore } from "@/lib/integrations/lti/grades";

function calculateMasteryFromResponses(
  responses: ConceptResponse[]
): MasteryScore {
  if (responses.length === 0) {
    return {
      score: 0,
      level: "NOT_STARTED",
      hasMisconceptions: false,
      isUnstable: false,
      misconceptionCount: 0,
    };
  }

  let weightedSum = 0;
  let weightTotal = 0;
  let misconceptionCount = 0;
  let hasUnstable = false;

  for (let i = 0; i < responses.length; i++) {
    const recencyWeight =
      0.5 + 0.5 * (i / Math.max(responses.length - 1, 1));
    const r = responses[i];
    const confidenceWeight = r.confidence
      ? CONFIDENCE_WEIGHTS[r.confidence]
      : 0.5;

    let signal: number;
    if (r.isCorrect && confidenceWeight >= 0.75) {
      signal = 1.0;
    } else if (r.isCorrect && confidenceWeight < 0.75) {
      signal = 0.4;
      hasUnstable = true;
    } else if (!r.isCorrect && confidenceWeight >= 0.75) {
      signal = -0.5;
      misconceptionCount++;
    } else {
      signal = 0.0;
    }

    const weight = recencyWeight * (1 + confidenceWeight);
    weightedSum += signal * weight;
    weightTotal += weight;
  }

  const raw = weightTotal > 0 ? weightedSum / weightTotal : 0;
  const mastery = Math.max(0, Math.min(100, ((raw + 0.5) * 100) / 1.5));
  const score = Math.round(mastery);

  return {
    score,
    level: masteryLevelFromScore(score),
    hasMisconceptions: misconceptionCount > 0,
    isUnstable: hasUnstable && misconceptionCount === 0,
    misconceptionCount,
  };
}

export async function updateConceptMastery(
  studentId: string,
  conceptId: string,
  courseId: string
) {
  const responses = await db.attemptResponse.findMany({
    where: {
      attempt: { studentId },
      question: { concepts: { some: { conceptId } } },
      isCorrect: { not: null },
    },
    select: {
      id: true,
      isCorrect: true,
      confidence: true,
      attempt: { select: { submittedAt: true } },
    },
    orderBy: { attempt: { submittedAt: "asc" } },
  });

  const mapped: ConceptResponse[] = responses.map((r) => ({
    isCorrect: r.isCorrect!,
    confidence: r.confidence,
    answeredAt: r.attempt.submittedAt ?? new Date(),
  }));

  const heuristic = calculateMasteryFromResponses(mapped);

  // ── Phase 8: BKT update ──────────────────────────────────────────────
  // Walk the suffix of responses that haven't been seen by KnowledgeState
  // yet (one BKT step per response, in order). The pKnown returned by
  // the *final* update is the source of truth for the persisted score.
  const existingKS = await readKnowledgeState(studentId, conceptId);
  const alreadyProcessed = existingKS?.responseCount ?? 0;
  const unprocessed = responses.slice(alreadyProcessed);
  let pKnown = existingKS?.pKnown ?? DEFAULT_BKT_PARAMS.pInit;
  for (const r of unprocessed) {
    const updated = await safeUpdateKnowledgeState({
      studentId,
      conceptId,
      courseId,
      isCorrect: r.isCorrect!,
      responseId: r.id,
      at: r.attempt.submittedAt ?? new Date(),
    });
    if (updated) pKnown = updated.pKnown;
  }

  const score = Math.round(pKnown * 100);
  const level = masteryLevelFromScore(score);

  const existing = await db.conceptMastery.findUnique({
    where: { studentId_conceptId: { studentId, conceptId } },
    select: { history: true },
  });

  const previousHistory = (existing?.history as MasterySnapshot[] | null) ?? [];

  // ── Stability computation ──────────────────────────────────────────
  // Get the previous stability from the last snapshot, or estimate from
  // the response history if this is the first time.
  const previousStability =
    previousHistory[previousHistory.length - 1]?.stability ??
    estimateInitialStability(mapped);

  // Determine if the most recent response was correct to update stability.
  const latestResponse = mapped[mapped.length - 1];
  const wasCorrect = latestResponse?.isCorrect ?? false;

  // Difficulty factor: error rate over last 10 responses (higher = harder concept)
  const recentResponses = mapped.slice(-10);
  const errorRate =
    recentResponses.length > 0
      ? recentResponses.filter((r) => !r.isCorrect).length / recentResponses.length
      : 0.5;

  const newStability = updateStability(wasCorrect, previousStability, errorRate);
  const hoursSinceLastSuccess = latestResponse
    ? Math.max(0, (Date.now() - latestResponse.answeredAt.getTime()) / (1000 * 60 * 60))
    : 0;
  const retention = computeRetention(hoursSinceLastSuccess, newStability);

  const snapshot: MasterySnapshot = {
    date: new Date().toISOString(),
    score,
    level,
    hasMisconceptions: heuristic.hasMisconceptions,
    stability: newStability,
    retention,
  };
  const history = [...previousHistory.slice(-49), snapshot];

  await db.conceptMastery.upsert({
    where: { studentId_conceptId: { studentId, conceptId } },
    update: {
      score,
      level,
      hasMisconceptions: heuristic.hasMisconceptions,
      isUnstable: heuristic.isUnstable,
      responseCount: mapped.length,
      lastAssessedAt: new Date(),
      history: JSON.parse(JSON.stringify(history)),
    },
    create: {
      studentId,
      conceptId,
      courseId,
      score,
      level,
      hasMisconceptions: heuristic.hasMisconceptions,
      isUnstable: heuristic.isUnstable,
      responseCount: mapped.length,
      lastAssessedAt: new Date(),
      history: JSON.parse(JSON.stringify(history)),
    },
  });

  const result: MasteryScore = {
    score,
    level,
    hasMisconceptions: heuristic.hasMisconceptions,
    isUnstable: heuristic.isUnstable,
    misconceptionCount: heuristic.misconceptionCount,
  };

  await logEvent({
    type: "MASTERY_UPDATED",
    userId: studentId,
    courseId,
    conceptId,
    payload: {
      score,
      level,
      hasMisconceptions: heuristic.hasMisconceptions,
      isUnstable: heuristic.isUnstable,
      stability: newStability,
      retention,
      pKnown,
    },
  });

  // Phase 17 — fire-and-forget AGS push to the LMS gradebook for
  // LTI-linked courses. Best-effort: the push helper checks for LTI
  // linkage internally and short-circuits with a recorded reason
  // when the course or student isn't LTI-provisioned.
  safePushAlpScore({
    studentId,
    courseId,
    score,
    maxScore: 100,
    comment: `AlpScore for concept ${conceptId} (${level})`,
  });

  return result;
}

export async function updateTopicMastery(
  studentId: string,
  topicId: string,
  courseId: string
) {
  const responses = await db.attemptResponse.findMany({
    where: {
      attempt: { studentId },
      question: { topics: { some: { topicId } } },
      isCorrect: { not: null },
    },
    select: {
      isCorrect: true,
      confidence: true,
      attempt: { select: { submittedAt: true } },
    },
    orderBy: { attempt: { submittedAt: "asc" } },
  });

  const mapped: ConceptResponse[] = responses.map((r) => ({
    isCorrect: r.isCorrect!,
    confidence: r.confidence,
    answeredAt: r.attempt.submittedAt ?? new Date(),
  }));

  const result = calculateMasteryFromResponses(mapped);

  const existing = await db.topicMastery.findUnique({
    where: { studentId_topicId: { studentId, topicId } },
    select: { history: true },
  });

  const previousHistory = (existing?.history as MasterySnapshot[] | null) ?? [];

  // ── Stability computation (same logic as concept mastery) ──────────
  const previousStability =
    previousHistory[previousHistory.length - 1]?.stability ??
    estimateInitialStability(mapped);
  const latestResponse = mapped[mapped.length - 1];
  const wasCorrect = latestResponse?.isCorrect ?? false;
  const recentResponses = mapped.slice(-10);
  const errorRate =
    recentResponses.length > 0
      ? recentResponses.filter((r) => !r.isCorrect).length / recentResponses.length
      : 0.5;
  const newStability = updateStability(wasCorrect, previousStability, errorRate);
  const hoursSince = latestResponse
    ? Math.max(0, (Date.now() - latestResponse.answeredAt.getTime()) / (1000 * 60 * 60))
    : 0;
  const retention = computeRetention(hoursSince, newStability);

  const snapshot: MasterySnapshot = {
    date: new Date().toISOString(),
    score: result.score,
    level: result.level,
    hasMisconceptions: result.hasMisconceptions,
    stability: newStability,
    retention,
  };
  const history = [...previousHistory.slice(-49), snapshot];

  await db.topicMastery.upsert({
    where: { studentId_topicId: { studentId, topicId } },
    update: {
      score: result.score,
      level: result.level,
      hasMisconceptions: result.hasMisconceptions,
      isUnstable: result.isUnstable,
      responseCount: mapped.length,
      lastAssessedAt: new Date(),
      history: JSON.parse(JSON.stringify(history)),
    },
    create: {
      studentId,
      topicId,
      courseId,
      score: result.score,
      level: result.level,
      hasMisconceptions: result.hasMisconceptions,
      isUnstable: result.isUnstable,
      responseCount: mapped.length,
      lastAssessedAt: new Date(),
      history: JSON.parse(JSON.stringify(history)),
    },
  });

  await logEvent({
    type: "MASTERY_UPDATED",
    userId: studentId,
    courseId,
    topicId,
    payload: {
      score: result.score,
      level: result.level,
      hasMisconceptions: result.hasMisconceptions,
      isUnstable: result.isUnstable,
    },
  });

  return result;
}

export async function updateAllMasteryForAttempt(attemptId: string) {
  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      assessment: { select: { courseId: true } },
      responses: {
        include: {
          question: {
            include: {
              concepts: { select: { conceptId: true } },
              topics: { select: { topicId: true } },
            },
          },
        },
      },
    },
  });

  if (!attempt) return;

  const courseId = attempt.assessment.courseId;
  const conceptIds = new Set<string>();
  const topicIds = new Set<string>();

  for (const response of attempt.responses) {
    for (const c of response.question.concepts) conceptIds.add(c.conceptId);
    for (const t of response.question.topics) topicIds.add(t.topicId);
  }

  const promises: Promise<MasteryScore>[] = [];

  for (const conceptId of conceptIds) {
    promises.push(
      updateConceptMastery(attempt.studentId, conceptId, courseId)
    );
  }

  for (const topicId of topicIds) {
    promises.push(
      updateTopicMastery(attempt.studentId, topicId, courseId)
    );
  }

  await Promise.all(promises);

  await invalidatePathPlanCache(attempt.studentId, courseId);
}

export async function getStudentCourseMastery(
  studentId: string,
  courseId: string
) {
  const [concepts, topics] = await Promise.all([
    db.conceptMastery.findMany({
      where: { studentId, courseId },
      include: { concept: { select: { name: true, sortOrder: true } } },
      orderBy: { score: "asc" },
    }),
    db.topicMastery.findMany({
      where: { studentId, courseId },
      include: { topic: { select: { name: true, sortOrder: true } } },
      orderBy: { score: "asc" },
    }),
  ]);

  return { concepts, topics };
}

export async function getClassMasteryHeatmap(courseId: string) {
  const [enrollments, conceptMastery, concepts] = await Promise.all([
    db.enrollment.findMany({
      where: { courseId },
      include: { student: { select: { id: true, name: true } } },
    }),
    db.conceptMastery.findMany({
      where: { courseId },
    }),
    db.concept.findMany({
      where: { courseId },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  const masteryMap = new Map<string, typeof conceptMastery>();
  for (const m of conceptMastery) {
    const key = m.studentId;
    if (!masteryMap.has(key)) masteryMap.set(key, []);
    masteryMap.get(key)!.push(m);
  }

  const students = enrollments.map((e) => ({
    id: e.student.id,
    name: e.student.name,
    mastery: masteryMap.get(e.student.id) ?? [],
  }));

  return { students, concepts };
}
