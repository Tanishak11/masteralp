/**
 * Knowledge Map builder — Pillar 7 (plan §4.5).
 *
 * Reads the *syllabus* (SyllabusLesson + SyllabusLessonConcept), the
 * *prereq graph* (ConceptPrerequisite), the *exam coverage*
 * (SyllabusKeyDate + SyllabusKeyDateConcept), and the per-student
 * *mastery overlay* (ConceptMastery), and assembles a typed
 * `KnowledgeMapData` payload ready for React Flow rendering.
 *
 * Pure DB read. No agent calls. Safe to call from a server component
 * or a route handler. Intended to be cached on `KnowledgeMapSnapshot`
 * with a 5-minute TTL — but the cache layer is a follow-up; today we
 * compute on every read.
 *
 * Schema notes:
 * - `SyllabusLesson.weekId → SyllabusWeek.weekNumber` is the X axis.
 * - `ConceptPrerequisite { dependentId, prerequisiteId }` defines the
 *   directed edges (prerequisite → dependent).
 * - `SyllabusKeyDateConcept` joins concepts to exams; we collect every
 *   exam-class key date (EXAM / MIDTERM / FINAL) into `examCoverage`.
 * - `ConceptMastery.score` (0–100, written by `mastery.ts` as
 *   `Math.round(pKnown * 100)`) drives the per-node mastery
 *   intensity. Missing rows = unstarted.
 *
 * The layout engine (`layoutEngine.ts`) runs *separately* on the DAG
 * to compute screen-space `x/y` for each node — keeping the builder
 * pure makes it easy to re-layout without re-querying.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getCurrentWeek } from "@/lib/services/syllabus-context";
import type {
  ExamCoverage,
  KnowledgeMapData,
  MapEdge,
  MapNode,
} from "@/lib/types/path";

const EXAM_LIKE_TYPES = ["EXAM", "MIDTERM", "FINAL"] as const;

export type BuildKnowledgeMapOptions = {
  studentId: string;
  courseId: string;
  /** Optional: filter exam coverage to a specific key-date (Pillar 7
   *  filter chips can pass this). When omitted, all upcoming exams
   *  contribute to the `examCoverage` field on each node. */
  examKeyDateId?: string;
};

export async function buildKnowledgeMap(
  opts: BuildKnowledgeMapOptions,
): Promise<KnowledgeMapData> {
  const { studentId, courseId, examKeyDateId } = opts;

  // Pull the syllabus's lesson → concept join + week metadata in one go.
  // We accept the wire-fattening because it lets us assign weekIndex
  // per concept without an N+1.
  const lessonConcepts = await db.syllabusLessonConcept.findMany({
    where: {
      lesson: { syllabus: { courseId } },
      conceptId: { not: null },
      concept: { courseId },
    },
    select: {
      conceptId: true,
      concept: { select: { id: true, name: true } },
      lesson: {
        select: {
          week: { select: { weekNumber: true } },
        },
      },
    },
  });

  // Per-concept earliest weekIndex (a concept can land on multiple lessons;
  // we want the first appearance on the X axis).
  const conceptToWeek = new Map<string, { name: string; weekIndex: number }>();
  for (const lc of lessonConcepts) {
    const id = lc.conceptId;
    if (!id || !lc.concept) continue;
    const week = lc.lesson.week.weekNumber ?? 0;
    const existing = conceptToWeek.get(id);
    if (!existing || week < existing.weekIndex) {
      conceptToWeek.set(id, { name: lc.concept.name, weekIndex: week });
    }
  }

  // Concepts that aren't on any syllabus lesson still belong on the map
  // (the professor may add them mid-term). Pull them in and assign
  // weekIndex = -1 so they cluster left of week 1.
  const unscheduled = await db.concept.findMany({
    where: {
      courseId,
      id: { notIn: Array.from(conceptToWeek.keys()) },
    },
    select: { id: true, name: true },
  });
  for (const c of unscheduled) {
    conceptToWeek.set(c.id, { name: c.name, weekIndex: -1 });
  }

  const conceptIds = Array.from(conceptToWeek.keys());
  if (conceptIds.length === 0) {
    return {
      nodes: [],
      edges: [],
      generatedAt: new Date().toISOString(),
      studentMastery: {},
      currentWeekNumber: null,
    };
  }

  // Pull mastery overlay + prereq edges + exam coverage + time-spent
  // + current-week resolution in parallel. Time-spent (Pillar 7) sums
  // `timeToAnswerMs` across every SessionQuestion the student has
  // answered for each concept, joining via StudySession.conceptId.
  // Missing rows = 0ms. Current week comes from the syllabus' TZ-
  // aware week range and powers the "This week" filter chip.
  const [masteryRows, prereqEdges, examCoverage, timeSpentMap, currentWeekNumber] =
    await Promise.all([
      db.conceptMastery.findMany({
        where: { studentId, courseId, conceptId: { in: conceptIds } },
        select: { conceptId: true, score: true, level: true },
      }),
      db.conceptPrerequisite.findMany({
        where: {
          prerequisiteId: { in: conceptIds },
          dependentId: { in: conceptIds },
        },
        select: { id: true, prerequisiteId: true, dependentId: true },
      }),
      safeMineExamCoverage({ courseId, conceptIds, examKeyDateId }),
      safeMineTimeSpentPerConcept({ studentId, courseId, conceptIds }),
      safeMineCurrentWeek({ courseId }),
    ]);

  // Index mastery by conceptId for O(1) lookup during node assembly.
  const masteryByConcept = new Map(
    masteryRows.map((m) => [m.conceptId, { score: m.score, level: m.level }]),
  );

  // Compute prereq depth (longest path from a foundation node) so the
  // layout engine has a sensible Y axis fallback.
  const adjacency = buildAdjacency(prereqEdges, conceptIds);
  const depthByConcept = computeDepths(adjacency, conceptIds);

  const nodes: MapNode[] = conceptIds.map((id) => {
    const meta = conceptToWeek.get(id)!;
    const mastery = masteryByConcept.get(id);
    const score = mastery?.score ?? 0;
    return {
      id,
      conceptId: id,
      label: meta.name,
      weekIndex: meta.weekIndex,
      prereqDepth: depthByConcept.get(id) ?? 0,
      masteryState: classifyMasteryState(score, mastery?.level),
      masteryScore: score,
      examCoverage: examCoverage.get(id) ?? [],
      timeSpentMs: timeSpentMap.get(id) ?? 0,
    };
  });

  const edges: MapEdge[] = prereqEdges.map((e) => ({
    id: e.id,
    sourceId: e.prerequisiteId,
    targetId: e.dependentId,
    kind: "prereq" as const,
  }));

  const studentMastery: Record<string, number> = {};
  for (const m of masteryRows) studentMastery[m.conceptId] = m.score;

  return {
    nodes,
    edges,
    generatedAt: new Date().toISOString(),
    studentMastery,
    currentWeekNumber,
  };
}

// ─── Layer miners ────────────────────────────────────────────────

async function safeMineExamCoverage(args: {
  courseId: string;
  conceptIds: string[];
  examKeyDateId?: string;
}): Promise<Map<string, ExamCoverage[]>> {
  try {
    const rows = await db.syllabusKeyDateConcept.findMany({
      where: {
        conceptId: { in: args.conceptIds },
        keyDate: {
          syllabus: { courseId: args.courseId },
          type: { in: [...EXAM_LIKE_TYPES] },
          ...(args.examKeyDateId ? { id: args.examKeyDateId } : {}),
        },
      },
      select: {
        conceptId: true,
        keyDate: {
          select: { id: true, title: true, gradeWeight: true },
        },
      },
    });
    const out = new Map<string, ExamCoverage[]>();
    for (const r of rows) {
      if (!r.conceptId) continue;
      const arr = out.get(r.conceptId) ?? [];
      arr.push({
        examKeyDateId: r.keyDate.id,
        examTitle: r.keyDate.title,
        weight: r.keyDate.gradeWeight ?? 0,
      });
      out.set(r.conceptId, arr);
    }
    return out;
  } catch (err) {
    logger.warn("knowledge-map-builder: exam coverage read failed", {
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return new Map();
  }
}

async function safeMineTimeSpentPerConcept(args: {
  studentId: string;
  courseId: string;
  conceptIds: string[];
}): Promise<Map<string, number>> {
  // The session-question table doesn't carry conceptId directly —
  // it's on the parent StudySession (the focus concept of the
  // session). Aggregate via groupBy on the join through sessionId.
  // Per-question routing-by-concept (when interleaving brings in a
  // different concept mid-session) isn't tracked granularly; this
  // approximation ties all answer-time to the session's focus concept.
  try {
    const rows = await db.studySession.findMany({
      where: {
        studentId: args.studentId,
        courseId: args.courseId,
        conceptId: { in: args.conceptIds },
      },
      select: {
        conceptId: true,
        questions: {
          where: { timeToAnswerMs: { not: null } },
          select: { timeToAnswerMs: true },
        },
      },
    });
    const out = new Map<string, number>();
    for (const s of rows) {
      if (!s.conceptId) continue;
      let total = out.get(s.conceptId) ?? 0;
      for (const q of s.questions) {
        if (typeof q.timeToAnswerMs === "number") {
          // Cap any single question at 5 minutes — a tab left open
          // shouldn't drag the per-concept total into hours.
          total += Math.min(q.timeToAnswerMs, 5 * 60 * 1000);
        }
      }
      out.set(s.conceptId, total);
    }
    return out;
  } catch (err) {
    logger.warn("knowledge-map-builder: time-spent query failed", {
      studentId: args.studentId,
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return new Map();
  }
}

async function safeMineCurrentWeek(args: {
  courseId: string;
}): Promise<number | null> {
  try {
    const syllabus = await db.syllabus.findUnique({
      where: { courseId: args.courseId },
      include: { weeks: { orderBy: { weekNumber: "asc" } } },
    });
    if (!syllabus || !syllabus.isPublished) return null;
    const result = getCurrentWeek(syllabus, syllabus.weeks, new Date());
    return result.weekNumber;
  } catch (err) {
    logger.warn("knowledge-map-builder: current-week resolution failed", {
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

// ─── Pure helpers ───────────────────────────────────────────────

function classifyMasteryState(
  score: number,
  level?: string,
): MapNode["masteryState"] {
  if (level === "MASTERED" || score >= 85) return "mastered";
  if (level === "NOT_STARTED" || (score === 0 && (!level || level === "NOT_STARTED"))) {
    return "unstarted";
  }
  return "in_progress";
}

type Edge = { prerequisiteId: string; dependentId: string };

function buildAdjacency(
  edges: { prerequisiteId: string; dependentId: string }[],
  conceptIds: string[],
): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const id of conceptIds) adj.set(id, []);
  for (const e of edges) {
    const arr = adj.get(e.prerequisiteId);
    if (arr) arr.push(e.dependentId);
  }
  return adj;
}

/**
 * Longest-path-from-source depth per node (DAG). Foundations get 0;
 * each downstream node is `1 + max(depth of its prerequisites)`. We
 * memoize via a single DFS pass with a stack-based recursion guard so
 * accidental cycles (shouldn't happen, but defensive) don't recurse.
 */
function computeDepths(
  adj: Map<string, string[]>,
  conceptIds: string[],
): Map<string, number> {
  const inDegree = new Map<string, number>();
  for (const id of conceptIds) inDegree.set(id, 0);
  for (const [, deps] of adj.entries()) {
    for (const d of deps) inDegree.set(d, (inDegree.get(d) ?? 0) + 1);
  }
  // Kahn's algorithm gives us a topological order; we walk it once.
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  const depth = new Map<string, number>();
  for (const id of conceptIds) depth.set(id, 0);
  while (queue.length > 0) {
    const u = queue.shift()!;
    const du = depth.get(u) ?? 0;
    for (const v of adj.get(u) ?? []) {
      depth.set(v, Math.max(depth.get(v) ?? 0, du + 1));
      const next = (inDegree.get(v) ?? 0) - 1;
      inDegree.set(v, next);
      if (next === 0) queue.push(v);
    }
  }
  return depth;
}
