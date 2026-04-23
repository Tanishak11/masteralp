import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { logEvent } from "@/lib/services/events";
import { awardXp } from "@/lib/services/gamification-scoring";
import { retrieveChunks, buildSourceContext } from "@/lib/services/retrieval";
import type { MicroLessonContent } from "@/lib/types/gamification";
import { DEFAULT_XP_REWARDS } from "@/lib/types/gamification";
import { getAIProvider } from "@/lib/ai/provider";

export async function generateMicroLesson(
  studentId: string,
  courseId: string,
  topicName: string,
  lessonType: string = "CONCEPT_BREAKDOWN",
  context?: { missedQuestion?: string; weaknessNote?: string }
): Promise<MicroLessonContent> {
  // Only pull from materials the professor has allowed to flow into
  // student-side AI. `audience: "student"` below enforces the same rule
  // inside retrieveChunks — this is belt-and-suspenders.
  const materials = await db.material.findMany({
    where: {
      courseId,
      processingStatus: "READY",
      studentUse: true,
    },
    select: { id: true, title: true, userId: true },
    take: 20,
  });

  const materialIds = materials.map((m) => m.id);
  let sourceContext = "";
  // Citations are stored as { topic, snippet } so the student UI can render
  // a topic label with the grounding passage on click. The stored column
  // (micro_lessons.sourceReferences) is a JSON type so we don't need a
  // migration for the shape change; legacy string[] data still renders.
  const sourceRefs: { topic: string; snippet: string }[] = [];

  if (materialIds.length > 0) {
    const chunks = await retrieveChunks({
      materialIds,
      query: topicName,
      topicHints: [topicName],
      topK: 10,
      userId: studentId,
      allowedUserIds: materials.map((m) => m.userId),
      audience: "student",
    });
    sourceContext = buildSourceContext(chunks, 4000);
    const seen = new Set<string>();
    for (const c of chunks) {
      const topic = c.matchedTopic ?? topicName;
      const snippet = c.text.slice(0, 240);
      const key = `${topic}::${snippet.slice(0, 40)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      sourceRefs.push({ topic, snippet });
    }
  }

  const typePrompts: Record<string, string> = {
    CONCEPT_BREAKDOWN: "Break down this concept into its simplest parts. Explain it like you're the best short-form educator on the planet.",
    MISTAKE_CORRECTION: "The student keeps getting this wrong. Explain exactly where most students go wrong and how to fix it.",
    FORMULA_BOOST: "Make this formula/fact stick. Use memory techniques, patterns, and quick mental shortcuts.",
    ANALOGY_EXPLANATION: "Explain this using a vivid, unexpected analogy that makes it instantly click.",
    TEST_REVIEW: "This is likely to be on the test. Frame it as 'what you absolutely need to know' in the most engaging way.",
    FAST_REVIEW: "Quick refresher before a retake. Hit the key points fast and memorably.",
    WRONG_ANSWER_FIX: "The student got this specific question wrong. Explain why the wrong answer seems right and why the correct answer is actually correct.",
  };

  const typeInstructions = typePrompts[lessonType] ?? typePrompts.CONCEPT_BREAKDOWN;

  try {
    const content = await getAIProvider().generateText({
      messages: [
        {
          role: "system",
          content: `You are MasterAlp, an elite short-form educational content creator. You create 60-second learning experiences that are smart, engaging, crisp, and memorable — like the best educational content on the internet, but grounded in real course material.

RULES:
1. Every fact MUST come from the source materials when available.
2. Be concise — each teaching beat should be 1-2 sentences max.
3. Use a strong hook that makes the student want to keep reading.
4. Include one vivid analogy or example.
5. Call out the most common mistake students make.
6. End with a memorable one-line recap.
7. Optionally include a quick concept check (MC question).

TONE: Smart, energetic, crisp, memorable, educational. NOT cringe. NOT childish. Think top-tier tutor, not social media influencer.

${typeInstructions}

Return valid JSON:
{
  "title": "string — catchy, educational title",
  "hook": "string — strong opening that grabs attention",
  "whyItMatters": "string — why understanding this is important",
  "teachingBeats": ["string — 3-5 fast teaching points, each 1-2 sentences"],
  "analogy": "string or null — vivid analogy/example",
  "commonMistake": "string or null — what most students get wrong",
  "recap": "string — one-line memorable takeaway",
  "conceptCheck": {
    "prompt": "string — quick MC question",
    "options": ["string — 4 options"],
    "correctIndex": number,
    "explanation": "string — why this is correct"
  } or null,
  "difficulty": "EASY" | "MEDIUM" | "HARD"
}`,
        },
        {
          role: "user",
          content: `Generate a micro-lesson about "${topicName}" for a student preparing for a reassessment.
${context?.missedQuestion ? `\nThey recently missed this question: "${context.missedQuestion}"` : ""}
${context?.weaknessNote ? `\nWeakness note: ${context.weaknessNote}` : ""}
${sourceContext ? `\nSOURCE MATERIALS:\n${sourceContext}` : "\nNo source materials available — use general academic knowledge but flag that."}`,
        },
      ],
      maxTokens: 1500,
      temperature: 0.7,
      json: true,
    });

    if (!content) return buildFallbackMicroLesson(topicName, lessonType, sourceRefs);

    const parsed = JSON.parse(content);
    return {
      ...parsed,
      lessonType,
      sourceReferences: sourceRefs,
    };
  } catch (err) {
    logger.error("Micro-lesson generation failed", { error: err instanceof Error ? err.message : String(err) });
    return buildFallbackMicroLesson(topicName, lessonType, sourceRefs);
  }
}

function buildFallbackMicroLesson(
  topicName: string,
  lessonType: string,
  sourceRefs: { topic: string; snippet: string }[]
): MicroLessonContent {
  return {
    title: `Quick Learn: ${topicName}`,
    hook: `This is where most students get ${topicName} wrong.`,
    whyItMatters: `Understanding ${topicName} is essential for your upcoming assessment and builds the foundation for related topics.`,
    teachingBeats: [
      `Start with the core definition of ${topicName} — make sure you can explain it in your own words.`,
      `Focus on the key relationships and how ${topicName} connects to other concepts in the course.`,
      `Practice applying ${topicName} to different scenarios, not just memorizing the definition.`,
    ],
    analogy: null,
    commonMistake: `Students often confuse surface-level understanding of ${topicName} with true mastery. Can you explain the "why" behind it?`,
    recap: `${topicName}: understand the principle, not just the procedure.`,
    conceptCheck: null,
    sourceReferences: sourceRefs,
    lessonType,
    difficulty: "MEDIUM",
  };
}

export async function saveMicroLesson(
  courseId: string,
  topicName: string,
  content: MicroLessonContent,
  generatedFor?: string
) {
  return db.microLesson.create({
    data: {
      courseId,
      topicName,
      lessonType: content.lessonType as "CONCEPT_BREAKDOWN" | "MISTAKE_CORRECTION" | "FORMULA_BOOST" | "ANALOGY_EXPLANATION" | "TEST_REVIEW" | "FAST_REVIEW" | "WRONG_ANSWER_FIX",
      title: content.title,
      hook: content.hook,
      whyItMatters: content.whyItMatters,
      teachingBeats: JSON.parse(JSON.stringify(content.teachingBeats)),
      analogy: content.analogy,
      commonMistake: content.commonMistake,
      recap: content.recap,
      conceptCheck: content.conceptCheck
        ? JSON.parse(JSON.stringify(content.conceptCheck))
        : null,
      sourceReferences: content.sourceReferences
        ? JSON.parse(JSON.stringify(content.sourceReferences))
        : null,
      difficulty: (content.difficulty as "EASY" | "MEDIUM" | "HARD") ?? "MEDIUM",
      generatedFor,
    },
  });
}

export async function recordMicroLessonView(
  lessonId: string,
  studentId: string,
  reaction?: string,
  action?: string,
  timeSpentSecs?: number
) {
  const view = await db.microLessonView.create({
    data: {
      lessonId,
      studentId,
      reaction,
      clickedAction: action,
      timeSpentSecs,
      completedAt: new Date(),
    },
  });

  const lesson = await db.microLesson.findUnique({
    where: { id: lessonId },
    select: { courseId: true },
  });

  if (lesson?.courseId) {
    await awardXp(
      studentId,
      lesson.courseId,
      DEFAULT_XP_REWARDS.completeMicroLesson,
      "micro_lesson_complete",
      lessonId
    );

    await logEvent({
      type: "MICRO_LESSON_COMPLETED",
      userId: studentId,
      courseId: lesson.courseId,
      payload: { lessonId, reaction, action },
    });
  }

  return view;
}

export async function getMicroLessonsForTopic(
  courseId: string,
  topicName: string,
  limit = 5
) {
  return db.microLesson.findMany({
    where: { courseId, topicName },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      views: {
        select: { id: true, reaction: true, completedAt: true },
        take: 1,
        orderBy: { createdAt: "desc" },
      },
    },
  });
}

export async function getPersonalizedMicroLessons(
  studentId: string,
  courseId: string,
  limit = 5
) {
  const weakTopics = await db.topicReadiness.findMany({
    where: {
      studentId,
      courseId,
      masteryState: { in: ["NOT_STARTED", "LEARNING", "UNSTABLE"] },
    },
    orderBy: { readinessScore: "asc" },
    take: limit,
    select: { topicName: true },
  });

  if (weakTopics.length === 0) return [];

  const topicNames = weakTopics.map((t) => t.topicName);

  return db.microLesson.findMany({
    where: { courseId, topicName: { in: topicNames } },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}
