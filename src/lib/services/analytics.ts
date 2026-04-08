import { db } from "@/lib/db";
import type { MisconceptionAlert } from "@/lib/types/analytics";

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
