import { db } from "@/lib/db";

function materialTagIds(tags: unknown): string[] {
  if (!tags || !Array.isArray(tags)) return [];
  return tags.filter((t): t is string => typeof t === "string");
}

export async function generateRemediationPlan(attemptId: string) {
  const attempt = await db.assessmentAttempt.findUnique({
    where: { id: attemptId },
    include: {
      assessment: { include: { course: true } },
      diagnostic: true,
    },
  });

  if (!attempt || !attempt.diagnostic) {
    throw new Error("Attempt or diagnostic not found");
  }

  interface TagPerf {
    id: string;
    name: string;
    percentage: number;
  }

  const weakTopics = (attempt.diagnostic.weakTopics as unknown as TagPerf[]) || [];
  const weakConcepts = (attempt.diagnostic.weakConcepts as unknown as TagPerf[]) || [];
  const weakObjectives = (attempt.diagnostic.weakObjectives as unknown as TagPerf[]) || [];

  const weakTagIds = [
    ...weakTopics.map((t) => t.id),
    ...weakConcepts.map((c) => c.id),
  ];

  // Read from the modern `Material` table (with uploads + analysis)
  // instead of the legacy `CourseMaterial` metadata table. Includes
  // materials the course's professor uploaded (courseId set) and any
  // materials scoped to this course.
  const courseMeta = await db.course.findUnique({
    where: { id: attempt.assessment.courseId },
    select: { professorId: true },
  });
  const allCourseMaterials = courseMeta
    ? await db.material.findMany({
        where: {
          courseId: attempt.assessment.courseId,
          userId: courseMeta.professorId,
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          materialType: true,
          description: true,
          storagePath: true,
          tags: true,
        },
      })
    : [];

  const weakIdSet = new Set(weakTagIds);
  const materials =
    weakTagIds.length === 0
      ? allCourseMaterials.slice(0, 10)
      : allCourseMaterials
          .filter((m) => {
            const ids = materialTagIds(m.tags);
            return ids.some((id) => weakIdSet.has(id));
          })
          .slice(0, 10);

  const recommendedMaterials = materials.map((m) => ({
    id: m.id,
    title: m.title,
    type: m.materialType,
    description: m.description,
    fileUrl: m.storagePath,
  }));

  const aiExplanations: { area: string; explanation: string; priority: number }[] = [];

  for (const topic of weakTopics) {
    aiExplanations.push({
      area: topic.name,
      explanation: `You scored ${Math.round(topic.percentage)}% on questions related to "${topic.name}". Focus on reviewing the core definitions, key formulas, and practice problems for this topic. Pay particular attention to the underlying concepts rather than memorizing procedures.`,
      priority: Math.round(100 - topic.percentage),
    });
  }

  for (const concept of weakConcepts) {
    aiExplanations.push({
      area: concept.name,
      explanation: `Your performance on "${concept.name}" was ${Math.round(concept.percentage)}%. This concept is foundational — make sure you understand it thoroughly before moving on. Try explaining it in your own words and work through examples step by step.`,
      priority: Math.round(100 - concept.percentage),
    });
  }

  aiExplanations.sort((a, b) => b.priority - a.priority);

  const practiceQuestions: { prompt: string; relatedArea: string; difficulty: string }[] = [];

  for (const topic of weakTopics.slice(0, 3)) {
    practiceQuestions.push({
      prompt: `Review and explain the key principles of ${topic.name}. What are the most important formulas or frameworks?`,
      relatedArea: topic.name,
      difficulty: "MEDIUM",
    });
  }

  for (const objective of weakObjectives.slice(0, 2)) {
    practiceQuestions.push({
      prompt: `Demonstrate your understanding: ${objective.name}`,
      relatedArea: objective.name,
      difficulty: "MEDIUM",
    });
  }

  await db.remediationPlan.upsert({
    where: { attemptId },
    update: {
      recommendedMaterials: JSON.parse(JSON.stringify(recommendedMaterials)),
      aiExplanations: JSON.parse(JSON.stringify(aiExplanations)),
      practiceQuestions: JSON.parse(JSON.stringify(practiceQuestions)),
      status: "NOT_STARTED",
    },
    create: {
      attemptId,
      studentId: attempt.studentId,
      recommendedMaterials: JSON.parse(JSON.stringify(recommendedMaterials)),
      aiExplanations: JSON.parse(JSON.stringify(aiExplanations)),
      practiceQuestions: JSON.parse(JSON.stringify(practiceQuestions)),
      status: "NOT_STARTED",
    },
  });
}
