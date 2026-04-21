import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { logEvent } from "@/lib/services/events";
import {
  calculatePoints,
  awardXp,
  updateCalibrationScore,
  updateOverallReadiness,
  checkAndAwardBadges,
  isWellCalibrated,
} from "@/lib/services/gamification-scoring";
import { DEFAULT_XP_REWARDS } from "@/lib/types/gamification";
import { retrieveChunks, buildSourceContext } from "@/lib/services/retrieval";
import { getAIProvider } from "@/lib/ai/provider";

export interface BossRoundQuestion {
  id: number;
  prompt: string;
  type: "MULTIPLE_CHOICE" | "TRUE_FALSE";
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
  difficulty: "MEDIUM" | "HARD";
  sourceReference?: string;
}

export async function generateBossRound(
  studentId: string,
  courseId: string,
  assessmentId?: string
) {
  const weakTopics = await db.topicReadiness.findMany({
    where: {
      studentId,
      courseId,
      masteryState: { in: ["NOT_STARTED", "LEARNING", "UNSTABLE"] },
    },
    orderBy: { readinessScore: "asc" },
    take: 5,
    select: { topicName: true, readinessScore: true },
  });

  const topicNames =
    weakTopics.length > 0
      ? weakTopics.map((t) => t.topicName)
      : ["General course material"];

  const materials = await db.material.findMany({
    where: { courseId, processingStatus: "READY" },
    select: { id: true, title: true, userId: true },
    take: 20,
  });

  let sourceContext = "";
  if (materials.length > 0) {
    const chunks = await retrieveChunks({
      materialIds: materials.map((m) => m.id),
      query: topicNames.join(" "),
      topK: 20,
      userId: studentId,
      allowedUserIds: materials.map((m) => m.userId),
    });
    sourceContext = buildSourceContext(chunks, 6000);
  }

  const questionCount = 8;

  let questions: BossRoundQuestion[] = [];

  if (sourceContext) {
    try {
      const content = await getAIProvider().generateText({
        messages: [
          {
            role: "system",
            content: `You are MasterAlp. Generate a BOSS ROUND — a high-stakes final challenge before a reassessment. Rules:
1. Target the student's WEAKEST concepts: ${topicNames.join(", ")}
2. Mix medium and hard difficulty
3. Questions must be answerable from source materials
4. Every question tests real understanding, not trivia
5. Include clear explanations referencing sources
6. Make it feel like a final boss fight — challenging but fair

Return JSON: { "questions": [{ "id": number, "prompt": string, "type": "MULTIPLE_CHOICE" | "TRUE_FALSE", "options": ["string"], "correctIndex": number, "explanation": string, "topic": string, "difficulty": "MEDIUM" | "HARD", "sourceReference": string }] }`,
          },
          {
            role: "user",
            content: `Generate ${questionCount} boss round questions targeting these weak areas: ${topicNames.join(", ")}

SOURCE MATERIALS:
${sourceContext}`,
          },
        ],
        maxTokens: 4000,
        temperature: 0.6,
        json: true,
      });

      if (content) {
        const parsed = JSON.parse(content);
        questions = (parsed.questions ?? []).map(
          (q: BossRoundQuestion, i: number) => ({
            ...q,
            id: i,
          })
        );
      }
    } catch (err) {
      logger.error("Boss round generation failed", { error: err instanceof Error ? err.message : String(err) });
    }
  }

  if (questions.length === 0) {
    questions = topicNames.slice(0, questionCount).map((topic, i) => ({
      id: i,
      prompt: `Explain the key principles of "${topic}" and how they apply in practice.`,
      type: "MULTIPLE_CHOICE" as const,
      options: [
        `Core definition of ${topic}`,
        `Application of ${topic}`,
        `Common misconception about ${topic}`,
        `All of the above`,
      ],
      correctIndex: 3,
      explanation: `Understanding ${topic} requires knowing the definition, applications, and common mistakes.`,
      topic,
      difficulty: "HARD" as const,
    }));
  }

  const currentReadiness = await db.overallReadiness.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
  });

  const attempt = await db.bossRoundAttempt.create({
    data: {
      studentId,
      courseId,
      assessmentId,
      difficulty: "HARD",
      questions: JSON.parse(JSON.stringify(questions)),
      totalQuestions: questions.length,
      readinessBefore: currentReadiness?.readinessScore ?? 0,
    },
  });

  return { attempt, questions };
}

export interface BossRoundSubmission {
  questionId: number;
  selectedIndex: number;
  confidence: number;
}

export async function submitBossRound(
  attemptId: string,
  studentId: string,
  submissions: BossRoundSubmission[]
) {
  const attempt = await db.bossRoundAttempt.findUnique({
    where: { id: attemptId },
  });

  if (!attempt || attempt.studentId !== studentId) {
    throw new Error("Boss round not found");
  }

  const questions = attempt.questions as unknown as BossRoundQuestion[];
  let correctCount = 0;
  let totalPoints = 0;
  let calibratedCount = 0;

  const responses: {
    questionId: number;
    selectedIndex: number;
    confidence: number;
    isCorrect: boolean;
    points: number;
  }[] = [];

  for (const sub of submissions) {
    const question = questions.find((q) => q.id === sub.questionId);
    if (!question) continue;

    const isCorrect = sub.selectedIndex === question.correctIndex;
    const points = calculatePoints(
      isCorrect,
      sub.confidence,
      question.difficulty
    );

    if (isCorrect) correctCount++;
    totalPoints += points;
    if (isWellCalibrated(isCorrect, sub.confidence)) calibratedCount++;

    responses.push({
      questionId: sub.questionId,
      selectedIndex: sub.selectedIndex,
      confidence: sub.confidence,
      isCorrect,
      points,
    });
  }

  const calibrationScore =
    submissions.length > 0 ? calibratedCount / submissions.length : 0;
  const passThreshold = 0.6;
  const passed = correctCount / questions.length >= passThreshold;

  await db.bossRoundAttempt.update({
    where: { id: attemptId },
    data: {
      responses: JSON.parse(JSON.stringify(responses)),
      correctCount,
      totalPoints,
      calibrationScore,
      passed,
      completedAt: new Date(),
    },
  });

  if (passed) {
    await awardXp(
      studentId,
      attempt.courseId,
      DEFAULT_XP_REWARDS.passBossRound,
      "boss_round_passed",
      attemptId
    );
  }

  await updateCalibrationScore(studentId, attempt.courseId);
  const readiness = await updateOverallReadiness(studentId, attempt.courseId);

  await db.bossRoundAttempt.update({
    where: { id: attemptId },
    data: { readinessAfter: readiness.readinessScore },
  });

  const newBadges = await checkAndAwardBadges(studentId, attempt.courseId);

  await logEvent({
    type: "BOSS_ROUND_COMPLETED",
    userId: studentId,
    courseId: attempt.courseId,
    payload: {
      attemptId,
      correctCount,
      totalQuestions: questions.length,
      totalPoints,
      calibrationScore,
      passed,
      readinessBefore: attempt.readinessBefore,
      readinessAfter: readiness.readinessScore,
    },
  });

  return {
    correctCount,
    totalQuestions: questions.length,
    totalPoints,
    calibrationScore,
    passed,
    readinessBefore: attempt.readinessBefore ?? 0,
    readinessAfter: readiness.readinessScore,
    responses,
    questions,
    newBadges,
  };
}

export async function getBossRoundHistory(
  studentId: string,
  courseId: string
) {
  return db.bossRoundAttempt.findMany({
    where: { studentId, courseId },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: {
      id: true,
      difficulty: true,
      totalQuestions: true,
      correctCount: true,
      totalPoints: true,
      calibrationScore: true,
      passed: true,
      readinessBefore: true,
      readinessAfter: true,
      completedAt: true,
      createdAt: true,
    },
  });
}
