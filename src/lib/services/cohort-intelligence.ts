/**
 * Phase 13 — Class Brain orchestrator.
 *
 * `regenerateCohortSnapshot()` is the single entry point. Daily cron and
 * the manual "Refresh now" button both call it. Everything heavy lives
 * in the smaller pure-function helpers under `cohort/`; this file
 * orchestrates the data pulls and writes the snapshot row.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { Prisma } from "@/generated/prisma/client";
import type { CohortSnapshot } from "@/generated/prisma/client";
import { councilCall } from "@/lib/agents/council/dispatch";
import {
  classStrategistAgent,
  type ClassStrategistOutput,
} from "@/lib/agents/definitions/council";
import type {
  CohortSnapshotPayload,
  ConceptAtRisk,
  MisconceptionCluster,
  PredictedScoreDistribution,
  StrategistSuppression,
  SuggestedIntervention,
  AtRiskStudent,
} from "@/lib/types/cohort";
import { dbscanCosine, type DbscanPoint } from "./cohort/dbscan";
import { anonymizeStudent } from "./cohort/anonymize";
import {
  aggregatePKnownByConcept,
  aggregateErrorTypesByConcept,
  deriveRiskSeverity,
  rankAtRiskStudents,
  type AtRiskCandidate,
} from "./cohort/aggregations";
import {
  predictAssessmentScore,
  binScoreDistribution,
  type QuestionForPrediction,
  type KnowledgeStateLite,
} from "./cohort/predict-exam-score";

const DBSCAN_EPS = 0.18; // cosine distance — ≥0.82 similarity to be a neighbor
const DBSCAN_MIN_PTS = 3;
const MEMORY_WINDOW_DAYS = 30;
const ERRORTYPE_WINDOW_DAYS = 14;
const UPCOMING_ASSESSMENT_HORIZON_DAYS = 21;
/// Pillar 10 — skip the Class Strategist call when an assessment closes
/// within this window. Avoids piling fresh "do this for your students"
/// nudges on top of exam-week stress.
const STRATEGIST_EXAM_SUPPRESS_DAYS = 3;

export interface RegenerateArgs {
  courseId: string;
  triggeredBy: "cron" | "manual";
  triggeredByUserId: string | null;
}

export async function regenerateCohortSnapshot(
  args: RegenerateArgs,
): Promise<CohortSnapshot> {
  const startedAt = Date.now();

  // ── Cohort + course basics ──────────────────────────────────────────
  const course = await db.course.findUniqueOrThrow({
    where: { id: args.courseId },
    select: {
      id: true,
      title: true,
      universityId: true,
      enrollments: {
        where: { status: "APPROVED" },
        select: { studentId: true },
      },
    },
  });
  const studentIds = course.enrollments.map((e) => e.studentId);
  const studentN = studentIds.length;

  // ── Cohort BKT rollup ───────────────────────────────────────────────
  const knowledgeStates = studentN
    ? await db.knowledgeState.findMany({
        where: { studentId: { in: studentIds } },
        select: { studentId: true, conceptId: true, pKnown: true, history: true },
      })
    : [];
  const conceptRollup = aggregatePKnownByConcept(
    knowledgeStates.map((k) => ({
      studentId: k.studentId,
      conceptId: k.conceptId,
      pKnown: k.pKnown,
    })),
  );

  // ── AgentMemory MISCONCEPTION embeddings (last 30d) ─────────────────
  const memoryRows = await fetchMisconceptionMemoryEmbeddings({
    courseId: args.courseId,
    studentIds,
    sinceDays: MEMORY_WINDOW_DAYS,
  });

  // ── AttemptResponse errorType frequencies (last 14d, joined to concept) ──
  const errorTypeRows = await fetchErrorTypeRows({
    courseId: args.courseId,
    studentIds,
    sinceDays: ERRORTYPE_WINDOW_DAYS,
  });
  const errorTypeRollup = aggregateErrorTypesByConcept(
    errorTypeRows.map((r) => ({
      studentId: r.studentId,
      conceptId: r.conceptId,
      errorType: r.errorType,
    })),
  );

  // ── Misconception clusters (DBSCAN on embeddings + errorType merge) ─
  const previousSnapshot = await db.cohortSnapshot.findFirst({
    where: { courseId: args.courseId },
    orderBy: { capturedAt: "desc" },
  });
  const clusters = buildMisconceptionClusters({
    memoryRows,
    errorTypeRollup,
    studentN,
    conceptNames: await fetchConceptNamesForCourse(args.courseId),
    courseId: args.courseId,
    previousPayload: (previousSnapshot?.payload ?? null) as CohortSnapshotPayload | null,
  });

  // ── Upcoming assessments + per-student score predictions ────────────
  const assessments = await fetchUpcomingAssessments({
    courseId: args.courseId,
    sinceDays: 0,
    untilDays: UPCOMING_ASSESSMENT_HORIZON_DAYS,
  });
  const predictedScoreDistribution = buildPredictedScoreDistributions({
    assessments,
    studentIds,
    knowledgeStates,
    previousPayload: (previousSnapshot?.payload ?? null) as CohortSnapshotPayload | null,
  });

  // ── Concepts at risk ────────────────────────────────────────────────
  const conceptNextExam = mapConceptToNextExam(assessments);
  const conceptsAtRisk: ConceptAtRisk[] = [];
  for (const c of conceptRollup) {
    if (c.studentN === 0) continue;
    const next = conceptNextExam.get(c.conceptId) ?? null;
    const daysUntilExam = next ? daysFromNow(next.dueDate) : null;
    const severity = deriveRiskSeverity({
      avgPKnown: c.avgPKnown,
      pctBelowProficient: c.pctBelowProficient,
      daysUntilExam,
    });
    if (severity === "low" && c.pctBelowProficient < 0.25) continue;
    conceptsAtRisk.push({
      conceptId: c.conceptId,
      conceptName:
        (await fetchConceptNamesForCourse(args.courseId)).get(c.conceptId) ??
        c.conceptId,
      avgPKnown: c.avgPKnown,
      pctBelowProficient: c.pctBelowProficient,
      nextExamId: next?.id ?? null,
      nextExamTitle: next?.title ?? null,
      daysUntilExam,
      severity,
    });
  }
  conceptsAtRisk.sort((a, b) => {
    const sev = severityRank(a.severity) - severityRank(b.severity);
    if (sev !== 0) return sev;
    return a.avgPKnown - b.avgPKnown;
  });

  // ── At-risk students (anonymized) ───────────────────────────────────
  const atRiskCandidates = await buildAtRiskCandidates({
    studentIds,
    knowledgeStates,
    courseId: args.courseId,
  });
  const ranked = rankAtRiskStudents(atRiskCandidates, 10);
  const atRiskStudents: AtRiskStudent[] = ranked.map((r) => {
    const anon = anonymizeStudent({
      courseId: args.courseId,
      studentId: r.studentId,
    });
    return {
      anonId: anon.anonId,
      realIdHash: anon.realIdHash,
      riskKind: r.riskKind,
      riskNote: r.riskNote,
      flagged: false,
    };
  });

  // ── Class Strategist (suggested interventions) ──────────────────────
  let suggestedInterventions: SuggestedIntervention[] = [];
  let strategistVersion = "v1";
  let strategistSuppressed: StrategistSuppression | null = null;

  // Pillar 10 cohort-pause: don't ask the Strategist for fresh "do this
  // Tuesday" nudges when the cohort is staring down an imminent exam.
  // Sorted-by-closesAt-asc means assessments[0] is the soonest.
  const nearestExamDays =
    assessments.length > 0 ? daysFromNow(assessments[0].dueDate) : null;
  const examWeekActive =
    nearestExamDays !== null &&
    nearestExamDays >= 0 &&
    nearestExamDays <= STRATEGIST_EXAM_SUPPRESS_DAYS;

  if (examWeekActive && assessments.length > 0) {
    strategistSuppressed = {
      reason: "exam_week",
      nextAssessmentTitle: assessments[0].title,
      daysUntil: nearestExamDays!,
    };
    strategistVersion = "v1:exam-week-suppressed";
    logger.info("class-strategist suppressed: exam_week", {
      courseId: args.courseId,
      nextAssessment: assessments[0].title,
      daysUntil: nearestExamDays,
    });
  } else {
    try {
      const conceptMaterials = await fetchConceptMaterials({
        courseId: args.courseId,
        conceptIds: conceptsAtRisk.slice(0, 10).map((c) => c.conceptId),
      });
      const strategistResult = await councilCall({
        agent: classStrategistAgent,
        ctx: {
          studentId: args.triggeredByUserId ?? `cohort-cron-${args.courseId}`,
          courseId: args.courseId,
          universityId: course.universityId ?? null,
        },
        input: {
          courseId: args.courseId,
          courseName: course.title,
          studentN,
          misconceptionClusters: clusters.map((c) => ({
            id: c.id,
            label: c.label,
            centroidConceptId: c.centroidConceptId,
            centroidConceptName: c.centroidConceptName,
            sharePct: c.sharePct,
            trend7d: c.trend7d,
          })),
          conceptsAtRisk: conceptsAtRisk.map((c) => ({
            conceptId: c.conceptId,
            conceptName: c.conceptName,
            avgPKnown: c.avgPKnown,
            pctBelowProficient: c.pctBelowProficient,
            daysUntilExam: c.daysUntilExam,
            severity: c.severity,
          })),
          upcomingAssessments: assessments.slice(0, 8).map((a) => ({
            title: a.title,
            dueDate: a.dueDate.toISOString(),
            conceptIds: a.conceptIds.slice(0, 50),
          })),
          conceptMaterials,
        },
      });
      suggestedInterventions = mapStrategistOutput(strategistResult.output);
      if (strategistResult.promptVersion) {
        strategistVersion = `v1:${strategistResult.promptVersion}`;
      }
    } catch (err) {
      logger.warn("class-strategist failed; persisting snapshot without interventions", {
        err: err instanceof Error ? err.message : String(err),
        courseId: args.courseId,
      });
    }
  }

  // ── Persist + audit ─────────────────────────────────────────────────
  const payload: CohortSnapshotPayload = {
    studentN,
    generatedAt: new Date().toISOString(),
    signalCounts: {
      memoryMisconceptions: memoryRows.length,
      errorTypeRecords: errorTypeRows.length,
    },
    misconceptionClusters: clusters,
    predictedScoreDistribution,
    conceptsAtRisk,
    suggestedInterventions,
    atRiskStudents,
    strategistSuppressed,
  };

  const latencyMs = Date.now() - startedAt;
  const snapshot = await db.cohortSnapshot.create({
    data: {
      courseId: args.courseId,
      generatorVersion: strategistVersion,
      payload: payload as unknown as object,
      studentN,
      latencyMs,
    },
  });

  try {
    await db.learningEvent.create({
      data: {
        type: "COHORT_SNAPSHOT_GENERATED",
        userId: args.triggeredByUserId ?? `cohort-cron-${args.courseId}`,
        courseId: args.courseId,
        payload: {
          snapshotId: snapshot.id,
          triggeredBy: args.triggeredBy,
          studentN,
          clusterCount: clusters.length,
          atRiskN: atRiskStudents.length,
          interventionN: suggestedInterventions.length,
          latencyMs,
        } as unknown as object,
      },
    });
  } catch {
    // Audit failures must not block the snapshot.
  }

  return snapshot;
}

// ─── Data pulls ─────────────────────────────────────────────────────────

interface MemoryRow {
  id: string;
  studentId: string;
  conceptHint: string | null; // best-effort concept tag from `source` (heuristic)
  vec: number[];
}

async function fetchMisconceptionMemoryEmbeddings(args: {
  courseId: string;
  studentIds: string[];
  sinceDays: number;
}): Promise<MemoryRow[]> {
  if (args.studentIds.length === 0) return [];
  const since = new Date(Date.now() - args.sinceDays * 24 * 60 * 60 * 1000);
  // Prisma's Unsupported() blocks selecting `embedding`; pull via raw SQL.
  const rows = await db.$queryRaw<
    { id: string; studentId: string; source: string; embedding: string }[]
  >(Prisma.sql`
    SELECT id, "studentId", source, embedding::text AS embedding
    FROM agent_memories
    WHERE "courseId" = ${args.courseId}
      AND type = 'MISCONCEPTION'
      AND "deletedAt" IS NULL
      AND embedding IS NOT NULL
      AND "createdAt" >= ${since}
      AND "studentId" = ANY(${args.studentIds})
    LIMIT 5000
  `);
  return rows.map((r) => ({
    id: r.id,
    studentId: r.studentId,
    conceptHint: extractConceptIdFromSource(r.source),
    vec: parsePgVector(r.embedding),
  }));
}

interface ErrorTypeRow {
  studentId: string;
  conceptId: string;
  errorType: string;
  errorTag: string | null;
}

async function fetchErrorTypeRows(args: {
  courseId: string;
  studentIds: string[];
  sinceDays: number;
}): Promise<ErrorTypeRow[]> {
  if (args.studentIds.length === 0) return [];
  const since = new Date(Date.now() - args.sinceDays * 24 * 60 * 60 * 1000);
  const responses = await db.attemptResponse.findMany({
    where: {
      errorType: { not: null },
      errorAnalyzedAt: { gte: since },
      attempt: {
        studentId: { in: args.studentIds },
        assessment: { courseId: args.courseId },
      },
    },
    select: {
      errorType: true,
      errorTag: true,
      attempt: { select: { studentId: true } },
      question: {
        select: { concepts: { select: { conceptId: true } } },
      },
    },
    take: 5000,
  });
  const rows: ErrorTypeRow[] = [];
  for (const r of responses) {
    if (!r.errorType) continue;
    for (const qc of r.question.concepts) {
      rows.push({
        studentId: r.attempt.studentId,
        conceptId: qc.conceptId,
        errorType: r.errorType,
        errorTag: r.errorTag ?? null,
      });
    }
  }
  return rows;
}

async function fetchConceptNamesForCourse(
  courseId: string,
): Promise<Map<string, string>> {
  const concepts = await db.concept.findMany({
    where: { courseId },
    select: { id: true, name: true },
  });
  return new Map(concepts.map((c) => [c.id, c.name]));
}

interface UpcomingAssessment {
  id: string;
  title: string;
  dueDate: Date;
  questions: QuestionForPrediction[];
  conceptIds: string[];
}

async function fetchUpcomingAssessments(args: {
  courseId: string;
  sinceDays: number;
  untilDays: number;
}): Promise<UpcomingAssessment[]> {
  const since = new Date(Date.now() - args.sinceDays * 24 * 60 * 60 * 1000);
  const until = new Date(Date.now() + args.untilDays * 24 * 60 * 60 * 1000);
  const rows = await db.assessment.findMany({
    where: {
      courseId: args.courseId,
      OR: [
        { closesAt: { gte: since, lte: until } },
        { publishedAt: { gte: since, lte: until } },
      ],
    },
    select: {
      id: true,
      title: true,
      closesAt: true,
      publishedAt: true,
      questions: {
        select: {
          id: true,
          points: true,
          difficulty: true,
          irtDifficulty: true,
          irtDiscrimination: true,
          concepts: { select: { conceptId: true } },
        },
      },
    },
    orderBy: { closesAt: "asc" },
    take: 16,
  });
  return rows.map((r) => {
    const dueDate = r.closesAt ?? r.publishedAt ?? new Date();
    const conceptIds = new Set<string>();
    const questions: QuestionForPrediction[] = r.questions.map((q) => {
      const cIds = q.concepts.map((c) => c.conceptId);
      cIds.forEach((id) => conceptIds.add(id));
      return {
        id: q.id,
        points: q.points,
        difficulty: q.difficulty,
        conceptIds: cIds,
        irtDifficulty: q.irtDifficulty,
        irtDiscrimination: q.irtDiscrimination,
      };
    });
    return {
      id: r.id,
      title: r.title,
      dueDate,
      questions,
      conceptIds: [...conceptIds],
    };
  });
}

async function fetchConceptMaterials(args: {
  courseId: string;
  conceptIds: string[];
}): Promise<{ conceptId: string; conceptName: string; chunks: string[] }[]> {
  if (args.conceptIds.length === 0) return [];
  const concepts = await db.concept.findMany({
    where: { id: { in: args.conceptIds }, courseId: args.courseId },
    select: { id: true, name: true },
  });
  // Pull a small sampling of material chunks scoped to the course; we
  // don't have a direct concept→chunk join in the schema, so we use the
  // course-wide chunks and the agent picks what fits. Keep this small.
  const chunks = await db.materialChunk.findMany({
    where: { material: { courseId: args.courseId } },
    select: { id: true, text: true },
    take: 60,
  });
  const sample = chunks.map((c) => c.text.slice(0, 480)).slice(0, 5);
  return concepts.map((c) => ({
    conceptId: c.id,
    conceptName: c.name,
    chunks: sample,
  }));
}

// ─── Cluster builder ────────────────────────────────────────────────────

interface ClusterBuilderArgs {
  memoryRows: MemoryRow[];
  errorTypeRollup: ReturnType<typeof aggregateErrorTypesByConcept>;
  studentN: number;
  conceptNames: Map<string, string>;
  courseId: string;
  previousPayload: CohortSnapshotPayload | null;
}

function buildMisconceptionClusters(
  args: ClusterBuilderArgs,
): MisconceptionCluster[] {
  if (args.memoryRows.length === 0 && args.errorTypeRollup.length === 0) return [];

  // Cluster the embeddings.
  const points: DbscanPoint[] = args.memoryRows.map((m) => ({
    id: m.id,
    vec: m.vec,
  }));
  const { clusters: rawClusters } =
    points.length >= DBSCAN_MIN_PTS
      ? dbscanCosine(points, DBSCAN_EPS, DBSCAN_MIN_PTS)
      : { clusters: [] as { id: string; pointIds: string[] }[] };

  const memById = new Map(args.memoryRows.map((m) => [m.id, m]));
  const previousById = new Map(
    (args.previousPayload?.misconceptionClusters ?? []).map((c) => [c.id, c]),
  );

  const out: MisconceptionCluster[] = [];

  for (const raw of rawClusters) {
    const members = raw.pointIds.map((id) => memById.get(id)).filter(Boolean) as MemoryRow[];
    if (members.length === 0) continue;

    // Centroid concept = most common conceptHint, if any.
    const conceptCounts = new Map<string, number>();
    for (const m of members) {
      if (m.conceptHint) {
        conceptCounts.set(m.conceptHint, (conceptCounts.get(m.conceptHint) ?? 0) + 1);
      }
    }
    let centroidConceptId: string | null = null;
    let topCount = 0;
    for (const [cid, count] of conceptCounts) {
      if (count > topCount) {
        topCount = count;
        centroidConceptId = cid;
      }
    }
    const centroidConceptName = centroidConceptId
      ? args.conceptNames.get(centroidConceptId) ?? null
      : null;

    const distinctStudents = new Set(members.map((m) => m.studentId));
    const sharePct =
      args.studentN > 0
        ? (distinctStudents.size / args.studentN) * 100
        : 0;

    // Trend: compare member count with previous snapshot's same-id cluster.
    const prev = previousById.get(raw.id);
    const trend7d: MisconceptionCluster["trend7d"] = !prev
      ? "rising"
      : members.length > prev.anonStudentIds.length * 1.1
        ? "rising"
        : members.length < prev.anonStudentIds.length * 0.9
          ? "falling"
          : "flat";

    // Anonymize student ids for drill-in.
    const anonStudentIds = [...distinctStudents].map(
      (sid) => anonymizeStudent({ courseId: args.courseId, studentId: sid }).anonId,
    );

    out.push({
      id: raw.id,
      label: centroidConceptName
        ? `${centroidConceptName} confusion`
        : `Cluster ${raw.id.slice(2, 6)}`,
      anonStudentIds,
      sampleMemoryIds: members.slice(0, 3).map((m) => m.id),
      centroidConceptId,
      centroidConceptName,
      sourceMix: { fromMemory: 1, fromErrorType: 0 },
      sharePct: Math.min(100, Math.round(sharePct * 10) / 10),
      trend7d,
    });
  }

  // Layer in error-type signal: top 5 (concept, errorType) pairs as
  // synthetic clusters when not already represented by an embedding cluster.
  const claimedConcepts = new Set(out.map((c) => c.centroidConceptId).filter(Boolean));
  for (const errRow of args.errorTypeRollup.slice(0, 8)) {
    if (claimedConcepts.has(errRow.conceptId)) continue;
    const conceptName = args.conceptNames.get(errRow.conceptId) ?? "Untitled concept";
    const sharePct =
      args.studentN > 0 ? (errRow.studentN / args.studentN) * 100 : 0;
    if (sharePct < 10) continue;
    out.push({
      id: `e-${errRow.conceptId.slice(0, 6)}-${errRow.errorType.slice(0, 3).toLowerCase()}`,
      label: `${conceptName} (${errRow.errorType.toLowerCase()})`,
      anonStudentIds: [], // not populated from errorType signal alone
      sampleMemoryIds: [],
      centroidConceptId: errRow.conceptId,
      centroidConceptName: conceptName,
      sourceMix: { fromMemory: 0, fromErrorType: 1 },
      sharePct: Math.round(sharePct * 10) / 10,
      trend7d: "flat",
    });
    claimedConcepts.add(errRow.conceptId);
  }

  out.sort((a, b) => b.sharePct - a.sharePct);
  return out.slice(0, 12);
}

// ─── Predicted score distribution builder ───────────────────────────────

function buildPredictedScoreDistributions(args: {
  assessments: UpcomingAssessment[];
  studentIds: string[];
  knowledgeStates: { studentId: string; conceptId: string; pKnown: number }[];
  previousPayload: CohortSnapshotPayload | null;
}): PredictedScoreDistribution[] {
  const ksByStudent = new Map<string, KnowledgeStateLite[]>();
  for (const ks of args.knowledgeStates) {
    const list = ksByStudent.get(ks.studentId) ?? [];
    list.push({ conceptId: ks.conceptId, pKnown: ks.pKnown });
    ksByStudent.set(ks.studentId, list);
  }

  const previousByAssessment = new Map(
    (args.previousPayload?.predictedScoreDistribution ?? []).map((d) => [
      d.assessmentId,
      d,
    ]),
  );

  const out: PredictedScoreDistribution[] = [];
  for (const a of args.assessments) {
    if (a.questions.length === 0) continue;
    const expectedScores: number[] = [];
    for (const sid of args.studentIds) {
      const ks = ksByStudent.get(sid) ?? [];
      const { expectedScore } = predictAssessmentScore({
        questions: a.questions,
        knowledgeStates: ks,
      });
      expectedScores.push(expectedScore);
    }
    const { bins, mean, stdev } = binScoreDistribution(expectedScores);
    const prev = previousByAssessment.get(a.id);
    out.push({
      assessmentId: a.id,
      assessmentTitle: a.title,
      dueDate: a.dueDate.toISOString(),
      bins,
      cohortMean: mean,
      cohortStdev: stdev,
      sevenDayDeltaMean: prev ? mean - prev.cohortMean : null,
    });
  }
  return out;
}

// ─── At-risk candidates ─────────────────────────────────────────────────

async function buildAtRiskCandidates(args: {
  studentIds: string[];
  knowledgeStates: {
    studentId: string;
    conceptId: string;
    pKnown: number;
    history: unknown;
  }[];
  courseId: string;
}): Promise<AtRiskCandidate[]> {
  if (args.studentIds.length === 0) return [];

  // Aggregate KnowledgeState.history for trailing-7d delta.
  const studentDelta = new Map<string, { sum: number; n: number }>();
  for (const ks of args.knowledgeStates) {
    const history = (ks.history ?? []) as Array<{
      pBefore: number;
      pAfter: number;
      ts: string;
    }>;
    if (!Array.isArray(history) || history.length === 0) continue;
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recent = history.filter((h) => Date.parse(h.ts) >= cutoff);
    if (recent.length === 0) continue;
    const delta = recent[recent.length - 1].pAfter - recent[0].pBefore;
    const bucket = studentDelta.get(ks.studentId) ?? { sum: 0, n: 0 };
    bucket.sum += delta;
    bucket.n++;
    studentDelta.set(ks.studentId, bucket);
  }

  // Boss-check failures and last response for a 7-day window.
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const sessionFailures = await db.sessionQuestion.findMany({
    where: {
      session: {
        studentId: { in: args.studentIds },
        courseId: args.courseId,
      },
      phase: "BOSS_CHECK",
      isCorrect: false,
      answeredAt: { gte: since },
    },
    select: { session: { select: { studentId: true } }, answeredAt: true },
  });
  const bossByStudent = new Map<string, number>();
  const lastByStudent = new Map<string, Date>();
  for (const sf of sessionFailures) {
    const sid = sf.session.studentId;
    bossByStudent.set(sid, (bossByStudent.get(sid) ?? 0) + 1);
    if (sf.answeredAt) {
      const cur = lastByStudent.get(sid);
      if (!cur || sf.answeredAt > cur) lastByStudent.set(sid, sf.answeredAt);
    }
  }

  const allLastResponses = await db.sessionQuestion.findMany({
    where: {
      session: {
        studentId: { in: args.studentIds },
        courseId: args.courseId,
      },
      answeredAt: { not: null },
    },
    select: { session: { select: { studentId: true } }, answeredAt: true },
    orderBy: { answeredAt: "desc" },
    take: 1000,
  });
  for (const r of allLastResponses) {
    if (!r.answeredAt) continue;
    const sid = r.session.studentId;
    const cur = lastByStudent.get(sid);
    if (!cur || r.answeredAt > cur) lastByStudent.set(sid, r.answeredAt);
  }

  const candidates: AtRiskCandidate[] = [];
  for (const sid of args.studentIds) {
    const delta = studentDelta.get(sid);
    const last = lastByStudent.get(sid) ?? null;
    candidates.push({
      studentId: sid,
      pKnownDelta7d: delta && delta.n > 0 ? delta.sum / delta.n : 0,
      bossFailures7d: bossByStudent.get(sid) ?? 0,
      daysSinceLastResponse: last
        ? Math.floor((Date.now() - last.getTime()) / (24 * 60 * 60 * 1000))
        : null,
    });
  }
  return candidates;
}

// ─── Strategist output → snapshot mapping ───────────────────────────────

function mapStrategistOutput(o: ClassStrategistOutput): SuggestedIntervention[] {
  return o.interventions.map((iv, idx) => ({
    id: `iv-${idx}-${slugify(iv.headline).slice(0, 24)}`,
    headline: iv.headline,
    rationale: iv.rationale,
    targetConceptIds: iv.targetConceptIds,
    estimatedMinutes: iv.estimatedMinutes,
    workedExampleSnippets: iv.workedExampleSnippets ?? [],
    weekDay: iv.weekDay,
  }));
}

// ─── Helpers ────────────────────────────────────────────────────────────

function severityRank(s: ConceptAtRisk["severity"]): number {
  return s === "high" ? 0 : s === "medium" ? 1 : 2;
}

function daysFromNow(date: Date): number {
  return Math.ceil((date.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
}

function mapConceptToNextExam(assessments: UpcomingAssessment[]): Map<
  string,
  { id: string; title: string; dueDate: Date }
> {
  const out = new Map<
    string,
    { id: string; title: string; dueDate: Date }
  >();
  const sorted = [...assessments].sort(
    (a, b) => a.dueDate.getTime() - b.dueDate.getTime(),
  );
  for (const a of sorted) {
    for (const cid of a.conceptIds) {
      if (!out.has(cid)) {
        out.set(cid, { id: a.id, title: a.title, dueDate: a.dueDate });
      }
    }
  }
  return out;
}

/// AgentMemory.source carries strings like "diagnostician:concept:abc123".
/// Best-effort extract a conceptId; return null when absent.
function extractConceptIdFromSource(source: string): string | null {
  const match = source.match(/concept:([a-z0-9_-]+)/i);
  return match ? match[1] : null;
}

function parsePgVector(literal: string): number[] {
  // pgvector format: "[1,2,3]" with floats. Strip brackets, split commas.
  const trimmed = literal.trim().replace(/^\[/, "").replace(/\]$/, "");
  if (!trimmed) return [];
  return trimmed.split(",").map((s) => Number.parseFloat(s.trim()));
}

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
