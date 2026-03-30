import { db } from "@/lib/db";

interface TagPerformance {
  id: string;
  name: string;
  correct: number;
  total: number;
  percentage: number;
}

export async function generateDiagnosticProfile(attemptId: string) {
  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      responses: {
        include: {
          question: {
            include: {
              topics: { include: { topic: true } },
              concepts: { include: { concept: true } },
              chapters: { include: { chapter: true } },
              objectives: { include: { learningObjective: true } },
            },
          },
        },
      },
    },
  });

  if (!attempt) throw new Error("Attempt not found");

  const topicPerf = new Map<string, { name: string; correct: number; total: number }>();
  const conceptPerf = new Map<string, { name: string; correct: number; total: number }>();
  const objectivePerf = new Map<string, { name: string; correct: number; total: number }>();

  const signals: Record<string, unknown>[] = [];

  for (const response of attempt.responses) {
    const isCorrect = response.isCorrect === true;

    for (const { topic } of response.question.topics) {
      const existing = topicPerf.get(topic.id) || { name: topic.name, correct: 0, total: 0 };
      existing.total++;
      if (isCorrect) existing.correct++;
      topicPerf.set(topic.id, existing);
    }

    for (const { concept } of response.question.concepts) {
      const existing = conceptPerf.get(concept.id) || { name: concept.name, correct: 0, total: 0 };
      existing.total++;
      if (isCorrect) existing.correct++;
      conceptPerf.set(concept.id, existing);
    }

    for (const { learningObjective } of response.question.objectives) {
      const existing = objectivePerf.get(learningObjective.id) || {
        name: learningObjective.code || learningObjective.description,
        correct: 0,
        total: 0,
      };
      existing.total++;
      if (isCorrect) existing.correct++;
      objectivePerf.set(learningObjective.id, existing);
    }

    if (
      response.confidence === "HIGH" || response.confidence === "VERY_HIGH"
    ) {
      if (!isCorrect) {
        signals.push({
          type: "HIGH_CONFIDENCE_INCORRECT",
          questionId: response.questionId,
          prompt: response.question.prompt.slice(0, 100),
        });
      }
    }

    if (
      response.confidence === "LOW" && isCorrect
    ) {
      signals.push({
        type: "LOW_CONFIDENCE_CORRECT",
        questionId: response.questionId,
        prompt: response.question.prompt.slice(0, 100),
      });
    }

    if (response.timeSpent && response.timeSpent < 10 && !isCorrect) {
      signals.push({
        type: "RUSHED_INCORRECT",
        questionId: response.questionId,
        timeSpent: response.timeSpent,
      });
    }
  }

  function toPerformanceArray(map: Map<string, { name: string; correct: number; total: number }>): TagPerformance[] {
    return Array.from(map.entries()).map(([id, data]) => ({
      id,
      name: data.name,
      correct: data.correct,
      total: data.total,
      percentage: data.total > 0 ? (data.correct / data.total) * 100 : 0,
    }));
  }

  const topicList = toPerformanceArray(topicPerf);
  const conceptList = toPerformanceArray(conceptPerf);
  const objectiveList = toPerformanceArray(objectivePerf);

  const weakTopics = topicList.filter((t) => t.percentage < 70).sort((a, b) => a.percentage - b.percentage);
  const weakConcepts = conceptList.filter((c) => c.percentage < 70).sort((a, b) => a.percentage - b.percentage);
  const weakObjectives = objectiveList.filter((o) => o.percentage < 70).sort((a, b) => a.percentage - b.percentage);
  const strongAreas = [
    ...topicList.filter((t) => t.percentage >= 80),
    ...conceptList.filter((c) => c.percentage >= 80),
  ];

  const studyPriorityOrder = [
    ...weakObjectives.map((o) => ({ type: "objective", ...o })),
    ...weakTopics.map((t) => ({ type: "topic", ...t })),
    ...weakConcepts.map((c) => ({ type: "concept", ...c })),
  ].sort((a, b) => a.percentage - b.percentage);

  const summaryParts: string[] = [];
  if (weakTopics.length > 0) {
    summaryParts.push(
      `Struggled with ${weakTopics.map((t) => t.name).join(", ")}`
    );
  }
  if (weakConcepts.length > 0) {
    summaryParts.push(
      `Weak concepts: ${weakConcepts.map((c) => c.name).join(", ")}`
    );
  }
  if (signals.some((s) => s.type === "HIGH_CONFIDENCE_INCORRECT")) {
    summaryParts.push("Some high-confidence answers were incorrect — possible misconceptions");
  }

  const diagnosticData = {
    weakTopics: JSON.parse(JSON.stringify(weakTopics)),
    weakConcepts: JSON.parse(JSON.stringify(weakConcepts)),
    weakObjectives: JSON.parse(JSON.stringify(weakObjectives)),
    strongAreas: JSON.parse(JSON.stringify(strongAreas)),
    signals: JSON.parse(JSON.stringify(signals)),
    summary: summaryParts.join(". ") + ".",
    studyPriorityOrder: JSON.parse(JSON.stringify(studyPriorityOrder)),
  };

  await db.diagnosticProfile.upsert({
    where: { attemptId },
    update: diagnosticData,
    create: {
      attemptId,
      studentId: attempt.studentId,
      ...diagnosticData,
    },
  });
}
