import { db } from "@/lib/db";
import type { MisconceptionAlert } from "@/lib/types/analytics";

// ───────────────────────────────────────────────────────────────────────────
//  Engagement
//
//  Used by the professor engagement dashboard at
//  /professor/courses/[courseId]/engagement. Single trip to the DB per
//  metric, parallelized via Promise.all. Returns shapes that the page
//  renders directly — no further processing on the client.
// ───────────────────────────────────────────────────────────────────────────

export interface CourseEngagement {
  enrollmentCount: number;
  // Active = at least one LearningEvent in the window
  dau: number;
  wau: number;
  studyPlan: {
    studentsWithActivePlan: number;
    activePlanShare: number; // 0..1
  };
  sessions: {
    started: number;
    completed: number;
    abandoned: number;
    completionRate: number; // 0..1, completed / started
    avgDurationMinutes: number | null;
  };
  materialViews: {
    totalViews: number;
    uniqueStudents: number;
    // Top materials by view count over the window
    topMaterials: { materialId: string; title: string; views: number }[];
  };
  explanationViews: number;
  // Per-day activity for the engagement-over-time chart (last 14 days)
  dailyActivity: { date: string; activeStudents: number; sessions: number }[];
}

export async function getCourseEngagement(
  courseId: string
): Promise<CourseEngagement> {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const oneDayAgo = new Date(now - dayMs);
  const sevenDaysAgo = new Date(now - 7 * dayMs);
  const fourteenDaysAgo = new Date(now - 14 * dayMs);

  // Roster — also constrains every "unique students" denominator.
  const enrollments = await db.enrollment.findMany({
    where: { courseId },
    select: { studentId: true },
  });
  const studentIds = enrollments.map((e) => e.studentId);
  const enrollmentCount = enrollments.length;

  if (enrollmentCount === 0) {
    return emptyEngagement();
  }

  const [
    dauEvents,
    wauEvents,
    activePlans,
    sessionsAll,
    materialViewEvents,
    explanationViewEvents,
    dailyEvents,
  ] = await Promise.all([
    // DAU — distinct students with ANY learning event in last 24h
    db.learningEvent.findMany({
      where: {
        courseId,
        userId: { in: studentIds },
        createdAt: { gte: oneDayAgo },
      },
      select: { userId: true },
      distinct: ["userId"],
    }),
    db.learningEvent.findMany({
      where: {
        courseId,
        userId: { in: studentIds },
        createdAt: { gte: sevenDaysAgo },
      },
      select: { userId: true },
      distinct: ["userId"],
    }),
    db.studyPlan.findMany({
      where: {
        courseId,
        studentId: { in: studentIds },
        status: "ACTIVE",
      },
      select: { studentId: true },
      distinct: ["studentId"],
    }),
    db.studySession.findMany({
      where: {
        courseId,
        studentId: { in: studentIds },
        startedAt: { gte: fourteenDaysAgo },
      },
      select: {
        status: true,
        startedAt: true,
        completedAt: true,
      },
    }),
    // MATERIAL_VIEWED events have payload.materialId — we group below.
    db.learningEvent.findMany({
      where: {
        courseId,
        userId: { in: studentIds },
        type: "MATERIAL_VIEWED",
        createdAt: { gte: fourteenDaysAgo },
      },
      select: { userId: true, payload: true },
    }),
    db.learningEvent.count({
      where: {
        courseId,
        userId: { in: studentIds },
        type: "EXPLANATION_VIEWED",
        createdAt: { gte: fourteenDaysAgo },
      },
    }),
    // For dailyActivity — pull all events in window once, bucket in JS.
    db.learningEvent.findMany({
      where: {
        courseId,
        userId: { in: studentIds },
        createdAt: { gte: fourteenDaysAgo },
      },
      select: { userId: true, createdAt: true, type: true },
    }),
  ]);

  // Sessions ──────────────────────────────────────────────────────────
  const sessionsByStatus = { ACTIVE: 0, COMPLETED: 0, ABANDONED: 0 };
  let totalDurationMs = 0;
  let durationSampleCount = 0;
  for (const s of sessionsAll) {
    if (s.status in sessionsByStatus) {
      sessionsByStatus[s.status as keyof typeof sessionsByStatus]++;
    }
    if (s.completedAt) {
      totalDurationMs += s.completedAt.getTime() - s.startedAt.getTime();
      durationSampleCount++;
    }
  }
  const started = sessionsAll.length;
  const completed = sessionsByStatus.COMPLETED;
  const abandoned = sessionsByStatus.ABANDONED;
  const completionRate = started > 0 ? completed / started : 0;
  const avgDurationMinutes =
    durationSampleCount > 0
      ? Math.round(totalDurationMs / durationSampleCount / 60_000)
      : null;

  // Material views ────────────────────────────────────────────────────
  const viewsByMaterial = new Map<string, number>();
  const uniqueViewers = new Set<string>();
  for (const ev of materialViewEvents) {
    uniqueViewers.add(ev.userId);
    const payload = ev.payload as { materialId?: string } | null;
    const id = payload?.materialId;
    if (!id) continue;
    viewsByMaterial.set(id, (viewsByMaterial.get(id) ?? 0) + 1);
  }
  const topMaterialIds = Array.from(viewsByMaterial.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const materialTitles = topMaterialIds.length
    ? await db.material.findMany({
        where: { id: { in: topMaterialIds.map(([id]) => id) } },
        select: { id: true, title: true },
      })
    : [];
  const titleById = new Map(materialTitles.map((m) => [m.id, m.title]));

  // Daily activity ────────────────────────────────────────────────────
  // Buckets are local-day strings (YYYY-MM-DD) for stable charting.
  const dayBuckets = new Map<
    string,
    { date: string; activeStudents: Set<string>; sessions: number }
  >();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now - i * dayMs);
    const key = d.toISOString().slice(0, 10);
    dayBuckets.set(key, { date: key, activeStudents: new Set(), sessions: 0 });
  }
  for (const ev of dailyEvents) {
    const key = ev.createdAt.toISOString().slice(0, 10);
    const bucket = dayBuckets.get(key);
    if (!bucket) continue;
    bucket.activeStudents.add(ev.userId);
    if (
      ev.type === "SESSION_STARTED" ||
      ev.type === "SESSION_COMPLETED" ||
      ev.type === "SESSION_ABANDONED"
    ) {
      bucket.sessions++;
    }
  }
  const dailyActivity = Array.from(dayBuckets.values()).map((b) => ({
    date: b.date,
    activeStudents: b.activeStudents.size,
    sessions: b.sessions,
  }));

  return {
    enrollmentCount,
    dau: dauEvents.length,
    wau: wauEvents.length,
    studyPlan: {
      studentsWithActivePlan: activePlans.length,
      activePlanShare: enrollmentCount
        ? activePlans.length / enrollmentCount
        : 0,
    },
    sessions: {
      started,
      completed,
      abandoned,
      completionRate,
      avgDurationMinutes,
    },
    materialViews: {
      totalViews: materialViewEvents.length,
      uniqueStudents: uniqueViewers.size,
      topMaterials: topMaterialIds.map(([id, views]) => ({
        materialId: id,
        title: titleById.get(id) ?? "(deleted material)",
        views,
      })),
    },
    explanationViews: explanationViewEvents,
    dailyActivity,
  };
}

function emptyEngagement(): CourseEngagement {
  return {
    enrollmentCount: 0,
    dau: 0,
    wau: 0,
    studyPlan: { studentsWithActivePlan: 0, activePlanShare: 0 },
    sessions: {
      started: 0,
      completed: 0,
      abandoned: 0,
      completionRate: 0,
      avgDurationMinutes: null,
    },
    materialViews: { totalViews: 0, uniqueStudents: 0, topMaterials: [] },
    explanationViews: 0,
    dailyActivity: [],
  };
}

export async function getCourseAnalytics(courseId: string) {
  const [
    enrollmentCount,
    assessmentCount,
    allAttempts,
    retakeCount,
    conceptMastery,
  ] = await Promise.all([
    db.enrollment.count({ where: { courseId } }),
    db.assessment.count({ where: { courseId } }),
    db.assessmentAttempt.findMany({
      where: { assessment: { courseId }, status: "GRADED" },
      include: {
        assessment: { select: { title: true } },
        student: { select: { id: true, name: true } },
        responses: {
          include: {
            question: {
              include: {
                topics: { include: { topic: true } },
                concepts: { include: { concept: true } },
              },
            },
          },
        },
      },
    }),
    db.retakeVersion.count({ where: { assessment: { courseId } } }),
    db.conceptMastery.findMany({
      where: { courseId },
      include: {
        concept: { select: { name: true } },
        student: { select: { id: true, name: true } },
      },
    }),
  ]);

  const avgScore =
    allAttempts.length > 0
      ? Math.round(
          allAttempts.reduce((sum, a) => sum + (a.percentage || 0), 0) /
            allAttempts.length
        )
      : null;

  const distribution = { "0-49": 0, "50-59": 0, "60-69": 0, "70-79": 0, "80-89": 0, "90-100": 0 };
  for (const a of allAttempts) {
    const p = a.percentage || 0;
    if (p < 50) distribution["0-49"]++;
    else if (p < 60) distribution["50-59"]++;
    else if (p < 70) distribution["60-69"]++;
    else if (p < 80) distribution["70-79"]++;
    else if (p < 90) distribution["80-89"]++;
    else distribution["90-100"]++;
  }

  const topicPerf = new Map<string, { name: string; correct: number; total: number }>();
  const confidenceSignals = { mastery: 0, unstable: 0, misconception: 0, knowledgeGap: 0 };

  for (const attempt of allAttempts) {
    for (const response of attempt.responses) {
      for (const { topic } of response.question.topics) {
        const existing = topicPerf.get(topic.id) || { name: topic.name, correct: 0, total: 0 };
        existing.total++;
        if (response.isCorrect) existing.correct++;
        topicPerf.set(topic.id, existing);
      }

      const conf = response.confidence;
      const isHighConf = conf === "HIGH" || conf === "VERY_HIGH";
      if (response.isCorrect && isHighConf) confidenceSignals.mastery++;
      else if (response.isCorrect && !isHighConf) confidenceSignals.unstable++;
      else if (!response.isCorrect && isHighConf) confidenceSignals.misconception++;
      else confidenceSignals.knowledgeGap++;
    }
  }

  const topicData = Array.from(topicPerf.values())
    .map((t) => ({
      name: t.name,
      mastery: t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0,
      responses: t.total,
    }))
    .sort((a, b) => a.mastery - b.mastery);

  const studentPerf = new Map<string, { name: string; totalScore: number; count: number }>();
  for (const a of allAttempts) {
    const existing = studentPerf.get(a.student.id) || {
      name: a.student.name,
      totalScore: 0,
      count: 0,
    };
    existing.totalScore += a.percentage || 0;
    existing.count++;
    studentPerf.set(a.student.id, existing);
  }

  const atRiskStudents = Array.from(studentPerf.values())
    .map((s) => ({ ...s, avg: Math.round(s.totalScore / s.count) }))
    .filter((s) => s.avg < 60)
    .sort((a, b) => a.avg - b.avg);

  const misconceptionAlerts = buildMisconceptionAlerts(conceptMastery);

  return {
    enrollmentCount,
    assessmentCount,
    attemptCount: allAttempts.length,
    retakeCount,
    avgScore,
    distribution,
    topicData,
    atRiskStudents,
    confidenceSignals,
    misconceptionAlerts,
  };
}

function buildMisconceptionAlerts(
  mastery: {
    conceptId: string;
    courseId: string;
    hasMisconceptions: boolean;
    concept: { name: string };
    student: { id: string; name: string };
  }[]
): MisconceptionAlert[] {
  const map = new Map<
    string,
    MisconceptionAlert & { studentIds: Set<string> }
  >();

  for (const m of mastery) {
    if (!m.hasMisconceptions) continue;
    const key = `${m.conceptId}-${m.courseId}`;
    if (!map.has(key)) {
      map.set(key, {
        studentId: "",
        studentName: "",
        conceptId: m.conceptId,
        conceptName: m.concept.name,
        courseId: m.courseId,
        courseName: "",
        count: 0,
        lastOccurredAt: new Date(),
        studentIds: new Set(),
      });
    }
    const entry = map.get(key)!;
    entry.studentIds.add(m.student.id);
    entry.count = entry.studentIds.size;
  }

  return Array.from(map.values())
    .sort((a, b) => b.count - a.count);
}

export async function getConfidenceAnalytics(courseId: string) {
  const responses = await db.attemptResponse.findMany({
    where: {
      attempt: { assessment: { courseId }, status: "GRADED" },
      isCorrect: { not: null },
    },
    include: {
      question: {
        include: {
          concepts: { include: { concept: true } },
        },
      },
    },
  });

  const conceptMap = new Map<
    string,
    { name: string; mastery: number; unstable: number; misconception: number; knowledgeGap: number; total: number }
  >();

  for (const r of responses) {
    for (const { concept } of r.question.concepts) {
      const entry = conceptMap.get(concept.id) ?? {
        name: concept.name,
        mastery: 0,
        unstable: 0,
        misconception: 0,
        knowledgeGap: 0,
        total: 0,
      };

      const isHighConf = r.confidence === "HIGH" || r.confidence === "VERY_HIGH";
      if (r.isCorrect && isHighConf) entry.mastery++;
      else if (r.isCorrect && !isHighConf) entry.unstable++;
      else if (!r.isCorrect && isHighConf) entry.misconception++;
      else entry.knowledgeGap++;
      entry.total++;

      conceptMap.set(concept.id, entry);
    }
  }

  return Array.from(conceptMap.entries()).map(([id, data]) => ({
    conceptId: id,
    ...data,
  }));
}
