import { differenceInCalendarDays, format, startOfDay } from "date-fns";

import { db } from "@/lib/db";
import { gradeTone, scoreToLetter, type GradeTone } from "@/lib/grade";
import type {
  NextBestActionKind,
  PathPlannerOutput,
} from "@/lib/agents/definitions/path-planner";
import {
  computeExamRelevanceMap,
  computeTimeToMasterMap,
  type Estimated,
} from "@/lib/services/path-metrics";
import type { AgentMemoryType } from "@/generated/prisma/client";

export type JourneyNodeState = "mastered" | "today" | "upcoming" | "notStarted";

export type JourneyNodeVM = {
  id: string;
  name: string;
  mastery: number;
  state: JourneyNodeState;
  dayLabel: string | null;
  estimatedMinutes: number | null;
  /// Agent-emitted: how reliable the mastery signal is (response count, recency).
  confidencePct: number;
  /// Agent-emitted: projected percentage-point change to final grade if mastered.
  gradeImpactPct: number;
  /// Agent-emitted: one-line reason this concept made the path. Cites a data point.
  reasonRecommended: string;
  /// Agent-emitted: what the student should *do* about this concept next.
  nextBestAction: NextBestActionKind;
  /// Computed from StudyMission.estimatedMinutes; falls back to mastery-driven estimate.
  timeToMasterMin: Estimated<number>;
  /// Computed from SyllabusKeyDate.gradeWeight links.
  examRelevancePct: Estimated<number>;
};

export type CoachWeakness = {
  conceptId: string;
  conceptName: string;
  mastery: number;
  reason: string;
};

export type CoachHighROI = {
  conceptId: string;
  conceptName: string;
  gradeImpactPct: number;
  timeToMasterMin: number;
};

export type CoachDeadline = {
  title: string;
  date: Date;
  daysAway: number;
};

export type CoachMemoryInsight = {
  id: string;
  type: AgentMemoryType;
  content: string;
};

export type CoachExamReadiness = {
  score: number;
  letter: string;
  tone: GradeTone;
  /// Projected percentage-point gain if the student completes today's action.
  /// Sourced from todayAction.why.evidence.confidencePct combined with the
  /// today node's gradeImpactPct — a rough but always-positive nudge.
  deltaIfTodayCompleted: number;
};

export type CoachBlock = {
  weakness: CoachWeakness | null;
  highROI: CoachHighROI | null;
  deadline: CoachDeadline | null;
  memoryInsight: CoachMemoryInsight | null;
  examReadiness: CoachExamReadiness;
};

export type JourneyViewModel = {
  nodes: JourneyNodeVM[];
  todayAction: PathPlannerOutput["bestNextAction"];
  upNext: Array<{
    rank: number;
    name: string;
    estimatedMinutes: number;
    dayLabel: string;
  }>;
  summit: {
    examTitle: string;
    examDate: Date | null;
    projectedScore: number;
    projectedLetter: string;
    projectedTone: GradeTone;
  };
  coach: CoachBlock;
};

const STATE_ORDER: Record<JourneyNodeState, number> = {
  mastered: 0,
  today: 1,
  upcoming: 2,
  notStarted: 3,
};

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function clampGradeImpact(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-10, Math.min(25, value));
}

export async function buildJourneyViewModel({
  studentId,
  courseId,
  planPayload,
}: {
  studentId: string;
  courseId: string;
  planPayload: PathPlannerOutput;
}): Promise<JourneyViewModel> {
  const today = startOfDay(new Date());
  const conceptIds = planPayload.mountainNodes.map((n) => n.id);
  const masteryByConceptId = new Map<string, number>(
    planPayload.mountainNodes.map((n) => [n.id, n.mastery]),
  );

  const [missions, finalKeyDate, syllabus, timeMap, relevanceMap, nextDeadline, memoryInsight] =
    await Promise.all([
      conceptIds.length === 0
        ? Promise.resolve([] as Array<{
            conceptId: string | null;
            targetDate: Date | null;
            estimatedMinutes: number | null;
          }>)
        : db.studyMission.findMany({
            where: {
              plan: { studentId, courseId },
              conceptId: { in: conceptIds },
              targetDate: { gte: today },
            },
            select: { conceptId: true, targetDate: true, estimatedMinutes: true },
            orderBy: { targetDate: "asc" },
          }),
      db.syllabusKeyDate.findFirst({
        where: { syllabus: { courseId }, type: "FINAL" },
        orderBy: { date: "asc" },
        select: { title: true, date: true },
      }),
      db.syllabus.findUnique({
        where: { courseId },
        select: { termEndDate: true },
      }),
      computeTimeToMasterMap(conceptIds, studentId, courseId, masteryByConceptId),
      computeExamRelevanceMap(conceptIds, courseId),
      // Closest upcoming deadline of any type — drives the "Upcoming deadline" card.
      db.syllabusKeyDate.findFirst({
        where: {
          syllabus: { courseId },
          date: { gte: today },
          type: { in: ["EXAM", "MIDTERM", "FINAL", "ASSIGNMENT_DUE", "PROJECT_DUE"] },
        },
        orderBy: { date: "asc" },
        select: { title: true, date: true },
      }),
      // Top non-deleted misconception or behavior — surfaced in the rail so the
      // student sees that the agent is using their personal data.
      db.agentMemory.findFirst({
        where: {
          studentId,
          deletedAt: null,
          type: { in: ["MISCONCEPTION", "BEHAVIOR", "PREFERENCE"] },
          OR: [{ courseId }, { courseId: null }],
        },
        orderBy: [{ confidence: "desc" }, { updatedAt: "desc" }],
        select: { id: true, type: true, content: true },
      }),
    ]);

  const missionByConceptId = new Map<
    string,
    { targetDate: Date | null; estimatedMinutes: number | null }
  >();
  for (const m of missions) {
    if (!m.conceptId || missionByConceptId.has(m.conceptId)) continue;
    missionByConceptId.set(m.conceptId, {
      targetDate: m.targetDate,
      estimatedMinutes: m.estimatedMinutes,
    });
  }

  const nodeVMs: JourneyNodeVM[] = planPayload.mountainNodes.map((n) => {
    const mission = missionByConceptId.get(n.id);
    let state: JourneyNodeState;
    let dayLabel: string | null;

    if (n.isMastered) {
      state = "mastered";
      dayLabel = "MASTERED";
    } else if (n.isToday) {
      state = "today";
      dayLabel = "TODAY";
    } else if (mission?.targetDate) {
      state = "upcoming";
      dayLabel = format(mission.targetDate, "EEE").toUpperCase();
    } else {
      state = "notStarted";
      dayLabel = null;
    }

    const timeToMasterMin = timeMap.get(n.id) ?? { value: 15, estimated: true };
    const examRelevancePct = relevanceMap.get(n.id) ?? { value: 0, estimated: true };

    return {
      id: n.id,
      name: n.name,
      mastery: n.mastery,
      state,
      dayLabel,
      estimatedMinutes: mission?.estimatedMinutes ?? null,
      confidencePct: clampPct(n.confidencePct),
      gradeImpactPct: clampGradeImpact(n.gradeImpactPct),
      reasonRecommended: n.reasonRecommended,
      nextBestAction: n.nextBestAction,
      timeToMasterMin,
      examRelevancePct,
    };
  });

  const sortedNodes = nodeVMs
    .map((vm, agentIndex) => ({ vm, agentIndex }))
    .sort((a, b) => {
      const stateDelta = STATE_ORDER[a.vm.state] - STATE_ORDER[b.vm.state];
      if (stateDelta !== 0) return stateDelta;
      if (a.vm.state === "upcoming") {
        const ad = missionByConceptId.get(a.vm.id)?.targetDate?.getTime() ?? 0;
        const bd = missionByConceptId.get(b.vm.id)?.targetDate?.getTime() ?? 0;
        if (ad !== bd) return ad - bd;
      }
      return a.agentIndex - b.agentIndex;
    })
    .map((x) => x.vm);

  const mastered = sortedNodes.filter((n) => n.state === "mastered");
  const todayNode = sortedNodes.find((n) => n.state === "today");
  const upcoming = sortedNodes.filter((n) => n.state === "upcoming");
  const notStarted = sortedNodes.filter((n) => n.state === "notStarted");

  const TARGET_VISIBLE = 7;
  const masteredSlice = mastered.slice(-3);
  const upcomingSlice = upcoming.slice(0, 3);
  const todaySlice = todayNode ? [todayNode] : [];
  const fixedCount = masteredSlice.length + todaySlice.length + upcomingSlice.length;
  const notStartedSlice = notStarted.slice(0, Math.max(1, TARGET_VISIBLE - fixedCount));

  const trimmedNodes: JourneyNodeVM[] = [
    ...masteredSlice,
    ...todaySlice,
    ...upcomingSlice,
    ...notStartedSlice,
  ];

  const upNext = upcoming.slice(0, 2).map((n, idx) => ({
    rank: idx + 2,
    name: n.name,
    estimatedMinutes: n.estimatedMinutes ?? 15,
    dayLabel: n.dayLabel ?? "",
  }));

  const examDate = finalKeyDate?.date ?? syllabus?.termEndDate ?? null;
  const examTitle = finalKeyDate?.title ?? "Final";
  const score = planPayload.projectedGrade.score;

  const coach = buildCoachBlock({
    score,
    todayNode,
    sortedNodes,
    nextDeadline,
    memoryInsight,
    today,
  });

  return {
    nodes: trimmedNodes,
    todayAction: planPayload.bestNextAction,
    upNext,
    summit: {
      examTitle,
      examDate,
      projectedScore: score,
      projectedLetter: scoreToLetter(score),
      projectedTone: gradeTone(score),
    },
    coach,
  };
}

function buildCoachBlock(opts: {
  score: number;
  todayNode: JourneyNodeVM | undefined;
  sortedNodes: JourneyNodeVM[];
  nextDeadline: { title: string; date: Date } | null;
  memoryInsight: { id: string; type: AgentMemoryType; content: string } | null;
  today: Date;
}): CoachBlock {
  const { score, todayNode, sortedNodes, nextDeadline, memoryInsight, today } = opts;

  // Weakness: lowest-mastery non-mastered concept the agent recommended.
  const candidates = sortedNodes.filter((n) => n.state !== "mastered");
  const weakest = candidates.reduce<JourneyNodeVM | null>(
    (acc, n) => (acc === null || n.mastery < acc.mastery ? n : acc),
    null,
  );
  const weakness: CoachWeakness | null = weakest
    ? {
        conceptId: weakest.id,
        conceptName: weakest.name,
        mastery: weakest.mastery,
        reason: weakest.reasonRecommended,
      }
    : null;

  // High ROI: best (gradeImpactPct / timeToMasterMin). Filter out negative
  // impact and sub-1-minute estimates so the score doesn't blow up.
  let bestRoi: { node: JourneyNodeVM; ratio: number } | null = null;
  for (const n of candidates) {
    const impact = n.gradeImpactPct;
    const minutes = Math.max(1, n.timeToMasterMin.value);
    if (impact <= 0) continue;
    const ratio = impact / minutes;
    if (bestRoi === null || ratio > bestRoi.ratio) bestRoi = { node: n, ratio };
  }
  const highROI: CoachHighROI | null = bestRoi
    ? {
        conceptId: bestRoi.node.id,
        conceptName: bestRoi.node.name,
        gradeImpactPct: bestRoi.node.gradeImpactPct,
        timeToMasterMin: bestRoi.node.timeToMasterMin.value,
      }
    : null;

  const deadline: CoachDeadline | null = nextDeadline
    ? {
        title: nextDeadline.title,
        date: nextDeadline.date,
        daysAway: Math.max(0, differenceInCalendarDays(nextDeadline.date, today)),
      }
    : null;

  const memory: CoachMemoryInsight | null = memoryInsight
    ? {
        id: memoryInsight.id,
        type: memoryInsight.type,
        content: memoryInsight.content,
      }
    : null;

  // Delta projection: the today node's grade impact, scaled by the agent's
  // confidence in its recommendation. Floored at 0.5 so the chip never reads
  // "+0%" — that signals broken data, not a genuine null effect.
  const deltaRaw = todayNode
    ? (todayNode.gradeImpactPct * todayNode.confidencePct) / 100
    : 0;
  const deltaIfTodayCompleted = todayNode ? Math.max(0.5, Math.round(deltaRaw * 10) / 10) : 0;

  return {
    weakness,
    highROI,
    deadline,
    memoryInsight: memory,
    examReadiness: {
      score,
      letter: scoreToLetter(score),
      tone: gradeTone(score),
      deltaIfTodayCompleted,
    },
  };
}
