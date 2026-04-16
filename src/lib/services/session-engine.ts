/**
 * session-engine.ts
 *
 * Server-side adaptive mastery loop: LEARN → QUICK_CHECK → PRACTICE →
 * REPAIR (conditional) → MASTERY_CHECK → COMPLETE.
 *
 * Every question is graded server-side. Correct answers never leave the DB
 * until after the student has answered.
 */

import { db } from "@/lib/db";
import { getAIProvider } from "@/lib/ai/provider";
import { generateTopicPractice, findCourseMaterials } from "@/lib/services/study-plan";
import { getDominantErrorPatterns, describeErrorPattern } from "@/lib/services/error-targeting";
import { resolveAnchorsForTopics, type MaterialAnchor } from "@/lib/services/material-grounding";
// validatePracticeQuestions is too strict for session use — we use normalizeQuestions instead
import { recordScoredPracticeResponse, awardXp } from "@/lib/services/gamification-scoring";
import { recordActivity } from "@/lib/services/streaks";
import { markStudyPlansStaleForStudent } from "@/lib/services/study-plan-freshness";
import { logEvent } from "@/lib/services/events";
import { logger } from "@/lib/logger";
import type {
  SessionState,
  SessionPhase,
  SessionProgress,
  AnswerFeedback,
  SessionResult,
  SessionQuestionPublic,
  LearnContent,
  MaterialAnchorPublic,
  ExplainResponse,
} from "@/lib/types/session";
import type { PracticeQuestion } from "@/lib/types/study-plan";

// ─── Constants ─────────────────────────────────────────────────────────────

const XP_LEARN_COMPLETE = 10;
const XP_CORRECT_ANSWER = 5;
const XP_MASTERY_PASS = 25;
const XP_REPAIR_COMPLETE = 15;

const QUICK_CHECK_COUNT = 2;
const PRACTICE_TARGET = 4;
const REPAIR_MAX = 4;
const MASTERY_CHECK_COUNT = 3;
const MAX_MASTERY_ATTEMPTS = 2;

// ─── Helpers ───────────────────────────────────────────────────────────────

function toPublicQuestion(q: {
  id: string;
  phase: string;
  questionText: string;
  questionType?: string;
  options: unknown;
  difficulty: string;
  sortOrder: number;
}): SessionQuestionPublic {
  return {
    id: q.id,
    phase: q.phase as SessionQuestionPublic["phase"],
    questionText: q.questionText,
    questionType: q.questionType,
    options: (q.options as string[] | null) ?? undefined,
    difficulty: q.difficulty,
    sortOrder: q.sortOrder,
  };
}

function anchorToPublic(a: MaterialAnchor): MaterialAnchorPublic {
  return {
    materialTitle: a.materialTitle,
    sectionTitle: a.sectionTitle,
    pageNumber: a.pageNumber,
    snippet: a.snippet,
    role: a.role,
  };
}

function buildPhaseProgress(phase: SessionPhase): SessionProgress["phaseProgress"] {
  const phases: SessionPhase[] = ["LEARN", "QUICK_CHECK", "PRACTICE", "REPAIR", "MASTERY_CHECK", "COMPLETE"];
  const idx = phases.indexOf(phase);
  const result: Record<string, "pending" | "active" | "completed" | "skipped"> = {};
  for (let i = 0; i < phases.length; i++) {
    if (i < idx) result[phases[i]] = "completed";
    else if (i === idx) result[phases[i]] = "active";
    else result[phases[i]] = "pending";
  }
  return result as SessionProgress["phaseProgress"];
}

function buildProgress(
  session: { currentPhase: string; consecutiveCorrect: number },
  questions: Array<{ isCorrect: boolean | null; studentAnswer: string | null }>,
): SessionProgress {
  const answered = questions.filter((q) => q.studentAnswer !== null);
  const correct = answered.filter((q) => q.isCorrect === true);
  return {
    questionsAnswered: answered.length,
    questionsCorrect: correct.length,
    currentStreak: session.consecutiveCorrect,
    phaseProgress: buildPhaseProgress(session.currentPhase as SessionPhase),
    estimatedRemainingQuestions: Math.max(0, MASTERY_CHECK_COUNT + 2 - answered.length),
  };
}

async function getNextUnanswered(sessionId: string): Promise<SessionQuestionPublic | undefined> {
  const q = await db.sessionQuestion.findFirst({
    where: { sessionId, studentAnswer: null },
    orderBy: { sortOrder: "asc" },
  });
  return q ? toPublicQuestion(q) : undefined;
}

/** Build the full SessionState from the DB. Used for resume and after mutations. */
async function buildSessionState(sessionId: string): Promise<SessionState> {
  const session = await db.studySession.findUniqueOrThrow({
    where: { id: sessionId },
    include: { questions: { orderBy: { sortOrder: "asc" } } },
  });

  const nextQ = session.questions.find((q) => q.studentAnswer === null);

  return {
    id: session.id,
    topicName: session.topicName,
    courseId: session.courseId,
    status: session.status as SessionState["status"],
    currentPhase: session.currentPhase as SessionPhase,
    currentDifficulty: session.currentDifficulty as SessionState["currentDifficulty"],
    learnContent: session.currentPhase === "LEARN" ? (session.learnContent as LearnContent | null) ?? undefined : undefined,
    currentQuestion: nextQ ? toPublicQuestion(nextQ) : undefined,
    progress: buildProgress(session, session.questions),
    result: session.status === "COMPLETED" ? (session.result as SessionResult | null) ?? undefined : undefined,
  };
}

// ─── Filter and store questions from PracticeQuestion[] ──────────────────────

/** Light validation + normalization. More tolerant than validatePracticeQuestions
 *  because we can derive correctAnswer from options+correctIndex. */
function normalizeQuestions(questions: PracticeQuestion[]): PracticeQuestion[] {
  return questions.filter((q) => {
    if (!q.prompt || q.prompt.length < 10) return false;
    // MC/TF with options: must have correctIndex
    if (q.options && q.options.length >= 2) {
      if (q.correctIndex == null || q.correctIndex < 0 || q.correctIndex >= q.options.length) return false;
      return true;
    }
    // Short answer: must have correctAnswer
    if (q.correctAnswer && q.correctAnswer.trim().length > 0) return true;
    return false;
  });
}

/** Fallback: generate a mix of MC + short-answer questions directly via AI
 *  when generateTopicPractice fails to produce gradeable questions. */
async function generateFallbackQuestions(
  topicName: string,
  count: number,
  difficulty: "EASY" | "MEDIUM" | "HARD",
): Promise<PracticeQuestion[]> {
  const ai = getAIProvider();
  // Always request at least 3 to improve reliability, then slice
  const requestCount = Math.max(count, 3);
  // Roughly half MC, half short-answer
  const mcCount = Math.ceil(requestCount / 2);
  const saCount = requestCount - mcCount;

  const raw = await ai.generateText({
    messages: [
      { role: "system", content: "You generate quiz questions. Output valid JSON only. No markdown fences." },
      {
        role: "user",
        content: `Generate ${requestCount} ${difficulty.toLowerCase()} questions about "${topicName}".
Include a MIX of question types: ${mcCount} multiple-choice and ${saCount} short-answer.

Return a JSON array where each item has:
- "type": either "MULTIPLE_CHOICE" or "SHORT_ANSWER"
- "prompt": the question text (string)

For MULTIPLE_CHOICE questions also include:
- "options": array of 4 answer choices (strings)
- "correctIndex": index (0-3) of the correct answer

For SHORT_ANSWER questions also include:
- "correctAnswer": the expected answer (a concise phrase or sentence)

All questions should include:
- "explanation": brief explanation of why the answer is correct (string)
- "difficulty": "${difficulty}"

Example:
[
  {"type":"MULTIPLE_CHOICE","prompt":"What is...?","options":["A","B","C","D"],"correctIndex":0,"explanation":"Because...","difficulty":"${difficulty}"},
  {"type":"SHORT_ANSWER","prompt":"Explain...","correctAnswer":"The answer is...","explanation":"Because...","difficulty":"${difficulty}"}
]`,
      },
    ],
    maxTokens: 2500,
    temperature: 0.4,
    json: true,
  });

  try {
    const parsed = JSON.parse(raw ?? "[]");
    const arr = Array.isArray(parsed) ? parsed : (parsed?.questions ? parsed.questions : []);
    return arr.map((q: Record<string, unknown>) => {
      const isShortAnswer = q.type === "SHORT_ANSWER" || (!q.options && q.correctAnswer);
      if (isShortAnswer) {
        return {
          type: "SHORT_ANSWER" as const,
          prompt: String(q.prompt ?? q.question ?? ""),
          correctAnswer: String(q.correctAnswer ?? q.correct_answer ?? ""),
          explanation: String(q.explanation ?? ""),
          topic: topicName,
          difficulty: (q.difficulty as "EASY" | "MEDIUM" | "HARD") ?? difficulty,
          rationale: "",
        };
      }
      return {
        type: "MULTIPLE_CHOICE" as const,
        prompt: String(q.prompt ?? q.question ?? ""),
        options: Array.isArray(q.options) ? q.options.map(String) : (Array.isArray(q.choices) ? q.choices.map(String) : []),
        correctIndex: typeof q.correctIndex === "number" ? q.correctIndex : (typeof q.correct_index === "number" ? q.correct_index : (typeof q.answer === "number" ? q.answer : 0)),
        explanation: String(q.explanation ?? ""),
        topic: topicName,
        difficulty: (q.difficulty as "EASY" | "MEDIUM" | "HARD") ?? difficulty,
        rationale: "",
      };
    });
  } catch {
    return [];
  }
}

async function storeQuestions(
  sessionId: string,
  phase: "LEARN_CHECK" | "PRACTICE" | "REPAIR" | "MASTERY_CHECK",
  questions: PracticeQuestion[],
  startOrder: number,
): Promise<void> {
  const valid = normalizeQuestions(questions);
  if (valid.length === 0) return;
  const data = valid.map((q, i) => ({
    sessionId,
    phase,
    questionText: q.prompt,
    options: q.options ?? undefined,
    correctAnswer: q.correctAnswer ?? q.options?.[q.correctIndex ?? 0] ?? "",
    correctIndex: q.correctIndex ?? null,
    explanation: q.explanation ?? null,
    difficulty: q.difficulty ?? "MEDIUM",
    sortOrder: startOrder + i,
  }));
  await db.sessionQuestion.createMany({ data });
}

// ─── Generate learn content via AI ──────────────────────────────────────────

async function generateLearnContent(
  topicName: string,
  anchors: MaterialAnchor[],
): Promise<LearnContent> {
  const ai = getAIProvider();
  const anchorContext = anchors
    .slice(0, 6)
    .map((a) => `[${a.materialTitle} — ${a.sectionTitle ?? ""}${a.pageNumber ? `, p.${a.pageNumber}` : ""}]\n${a.snippet}`)
    .join("\n\n");

  const prompt = `You are a patient, encouraging tutor. The student needs to learn the topic "${topicName}".

Here are excerpts from their actual course materials:
${anchorContext || "(No specific material excerpts available — explain the concept generally.)"}

Generate a JSON object with these fields:
- "simple": A clear, concise explanation (3-4 sentences) that a beginner could follow. Use simple language.
- "deeper": A more thorough explanation (2-3 paragraphs) with technical detail.
- "whyItMatters": 1-2 sentences explaining why this concept is important and where it shows up.
- "commonMistake": 1-2 sentences about the most common mistake students make with this concept and how to avoid it.
- "sourceGrounding": 1 sentence referencing which material this comes from (e.g., "This is covered in Lecture 4, slides 12-18").

Keep it grounded in their actual course materials. Do NOT invent information beyond what the materials cover.`;

  const raw = await ai.generateText({
    messages: [
      { role: "system", content: "You output valid JSON only. No markdown fences." },
      { role: "user", content: prompt },
    ],
    maxTokens: 1500,
    temperature: 0.3,
    json: true,
  });

  try {
    const parsed = JSON.parse(raw ?? "{}") as Record<string, string>;
    return {
      simple: parsed.simple || `Let's explore ${topicName} together.`,
      deeper: parsed.deeper || "",
      whyItMatters: parsed.whyItMatters || "",
      commonMistake: parsed.commonMistake || "",
      sourceGrounding: parsed.sourceGrounding || "",
      materialAnchors: anchors.slice(0, 4).map(anchorToPublic),
    };
  } catch {
    return {
      simple: `Let's explore ${topicName} together.`,
      deeper: "",
      whyItMatters: "",
      commonMistake: "",
      sourceGrounding: "",
      materialAnchors: anchors.slice(0, 4).map(anchorToPublic),
    };
  }
}

// ─── START SESSION ──────────────────────────────────────────────────────────

export async function startSession(
  studentId: string,
  courseId: string,
  rawTopicName: string,
  missionId?: string,
): Promise<SessionState> {
  // Clean topic name — strip mission type prefixes
  const topicName = rawTopicName.replace(/^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i, "").trim();

  // Idempotency: if an ACTIVE session already exists for this mission (or
  // topic when no missionId is provided), return it instead of creating a
  // duplicate. This handles rapid double-clicks and network retries.
  const existing = await db.studySession.findFirst({
    where: {
      studentId,
      courseId,
      topicName,
      status: "ACTIVE",
      ...(missionId ? { missionId } : {}),
    },
  });
  if (existing) return buildSessionState(existing.id);

  // Get current mastery
  const mastery = await db.topicMastery.findFirst({
    where: { studentId, topic: { courseId, name: topicName } },
  });
  const masteryBefore = mastery?.score ?? 0;

  // Resolve material anchors
  const { studentMaterials, professorMaterials, professorIds } =
    await findCourseMaterials(studentId, courseId);
  const allMaterialIds = [
    ...studentMaterials.map((m) => m.id),
    ...professorMaterials.map((m) => m.id),
  ];
  const allowedUserIds = [studentId, ...professorIds];

  let anchors: MaterialAnchor[] = [];
  try {
    const resolutions = await resolveAnchorsForTopics([topicName], {
      courseId,
      userId: studentId,
      allowedUserIds,
      materialIds: allMaterialIds.length > 0 ? allMaterialIds : undefined,
      perTopicLimit: 6,
    });
    anchors = resolutions[0]?.anchors ?? [];
  } catch {
    // Grounding may fail if no materials — that's OK, proceed without
  }

  // Generate learn content
  const learnContent = await generateLearnContent(topicName, anchors);

  // Generate quick-check questions
  let quickCheckQs: PracticeQuestion[] = [];
  try {
    const raw = await generateTopicPractice(studentId, courseId, topicName, QUICK_CHECK_COUNT, "EASY");
    quickCheckQs = normalizeQuestions(raw).slice(0, QUICK_CHECK_COUNT);
  } catch {
    // If question gen fails, we'll let the student skip to practice
  }

  // Mastery-aware starting difficulty — don't waste an advanced student's
  // time on EASY recall if they're already DEVELOPING+.
  const startingDifficulty: "EASY" | "MEDIUM" | "HARD" =
    masteryBefore >= 0.6 ? "HARD" : masteryBefore >= 0.3 ? "MEDIUM" : "EASY";

  // Create session
  const session = await db.studySession.create({
    data: {
      studentId,
      courseId,
      topicName,
      missionId: missionId ?? null,
      status: "ACTIVE",
      currentPhase: "LEARN",
      learnContent: learnContent as object,
      masteryBefore,
      currentDifficulty: startingDifficulty,
    },
  });

  // Store quick-check questions
  if (quickCheckQs.length > 0) {
    await storeQuestions(session.id, "LEARN_CHECK", quickCheckQs, 0);
  }

  await logEvent({
    type: "SESSION_STARTED",
    userId: studentId,
    courseId,
    payload: { sessionId: session.id, topicName, missionId },
  });

  return buildSessionState(session.id);
}

// ─── ADVANCE PHASE (called when student clicks "ready" after Learn) ─────────

export async function advanceFromLearn(
  sessionId: string,
  studentId: string,
): Promise<SessionState> {
  const session = await db.studySession.findUniqueOrThrow({ where: { id: sessionId } });
  if (session.studentId !== studentId) throw new Error("Unauthorized");
  if (session.currentPhase !== "LEARN") throw new Error("Not in LEARN phase");

  // Check if we have quick-check questions
  const qcCount = await db.sessionQuestion.count({
    where: { sessionId, phase: "LEARN_CHECK" },
  });

  let nextPhase: "LEARN" | "QUICK_CHECK" | "PRACTICE" | "REPAIR" | "MASTERY_CHECK" | "COMPLETE" = qcCount > 0 ? "QUICK_CHECK" : "PRACTICE";

  // Always generate practice questions ahead of time so they're ready
  const practiceCount = await db.sessionQuestion.count({ where: { sessionId, phase: "PRACTICE" } });
  if (practiceCount === 0) {
    const existingCount = await db.sessionQuestion.count({ where: { sessionId } });
    const qs = await generateQuestionsWithFallback(studentId, session.courseId, session.topicName, PRACTICE_TARGET, "EASY");
    if (qs.length > 0) {
      await storeQuestions(sessionId, "PRACTICE", qs.slice(0, PRACTICE_TARGET), existingCount);
    }
  }

  // If we planned QUICK_CHECK but have no LEARN_CHECK questions, skip to PRACTICE
  if (nextPhase === "QUICK_CHECK" && qcCount === 0) {
    nextPhase = "PRACTICE";
  }

  await db.studySession.update({
    where: { id: sessionId },
    data: { currentPhase: nextPhase },
  });

  // Award XP for completing learn phase
  await awardXp(studentId, session.courseId, XP_LEARN_COMPLETE, "Completed learn phase", sessionId);

  return buildSessionState(sessionId);
}

// ─── TEXT ANSWER GRADING ────────────────────────────────────────────────────

const CORRECT_THRESHOLD = 0.7;

interface TextGradeResult {
  score: number;   // 0.0 – 1.0
  feedback: string; // AI-generated explanation of the score
}

/**
 * AI-powered grading for text/short-answer questions.
 * Returns a score (0-1) and brief feedback explaining the grade.
 * Falls back to heuristic keyword overlap if AI is unavailable.
 */
async function gradeSessionTextAnswer(
  questionText: string,
  correctAnswer: string,
  studentAnswer: string,
): Promise<TextGradeResult> {
  // Quick exact-match shortcut
  if (studentAnswer.trim().toLowerCase() === correctAnswer.trim().toLowerCase()) {
    return { score: 1.0, feedback: "Perfect match." };
  }

  // Empty answer
  if (!studentAnswer.trim()) {
    return { score: 0, feedback: "No answer provided." };
  }

  try {
    const ai = getAIProvider();
    const raw = await ai.generateText({
      messages: [
        {
          role: "system",
          content: `You grade student answers. Return ONLY valid JSON: {"score": <number 0-10>, "feedback": "<1-2 sentences>"}
Score guide:
- 10: Perfect or equivalent answer
- 7-9: Correct core idea with minor omissions or wording differences
- 4-6: Partially correct — shows some understanding but missing key elements
- 1-3: Mostly wrong but shows minimal relevant knowledge
- 0: Completely wrong or irrelevant
Be fair — synonyms and rephrasings of the correct answer should score high.`,
        },
        {
          role: "user",
          content: `Question: ${questionText}\nExpected answer: ${correctAnswer}\nStudent answer: ${studentAnswer}`,
        },
      ],
      maxTokens: 150,
      temperature: 0.1,
      json: true,
    });

    if (raw) {
      const parsed = JSON.parse(raw);
      const rawScore = typeof parsed.score === "number" ? parsed.score : 5;
      const score = Math.max(0, Math.min(1, rawScore / 10));
      const feedback = typeof parsed.feedback === "string" ? parsed.feedback : "";
      return { score, feedback };
    }
  } catch (err) {
    logger.warn("AI text grading failed, using heuristic fallback", { error: String(err) });
  }

  // Heuristic fallback: keyword overlap
  return heuristicGrade(correctAnswer, studentAnswer);
}

/** Keyword-overlap heuristic when AI is unavailable. */
function heuristicGrade(correctAnswer: string, studentAnswer: string): TextGradeResult {
  const normalize = (s: string) =>
    s.toLowerCase().split(/\s+/).filter((w) => w.length > 2);

  const expectedWords = new Set(normalize(correctAnswer));
  const studentWords = normalize(studentAnswer);

  if (expectedWords.size === 0) {
    return { score: 0.5, feedback: "Could not evaluate automatically." };
  }

  const overlap = studentWords.filter((w) => expectedWords.has(w)).length;
  const ratio = overlap / expectedWords.size;
  const score = Math.min(1, ratio * 1.2); // slight boost for partial overlap

  let feedback: string;
  if (score >= 0.8) feedback = "Your answer covers the key concepts.";
  else if (score >= 0.5) feedback = "Your answer partially covers the expected concepts.";
  else if (score > 0) feedback = "Your answer touches on some relevant ideas but is missing key elements.";
  else feedback = "Your answer doesn't match the expected concepts.";

  return { score: Math.round(score * 100) / 100, feedback };
}

// ─── ANSWER QUESTION ────────────────────────────────────────────────────────

export async function answerQuestion(
  sessionId: string,
  studentId: string,
  questionId: string,
  answer: { selectedIndex?: number; text?: string; confidence: number; timeMs: number },
): Promise<AnswerFeedback> {
  const session = await db.studySession.findUniqueOrThrow({ where: { id: sessionId } });
  if (session.studentId !== studentId) throw new Error("Unauthorized");

  const question = await db.sessionQuestion.findUniqueOrThrow({ where: { id: questionId } });
  if (question.sessionId !== sessionId) throw new Error("Question not in this session");
  if (question.studentAnswer !== null) throw new Error("Already answered");

  // Grade — MC uses exact index match; text uses AI-powered partial credit
  let isCorrect = false;
  let score: number | null = null;
  let gradingFeedback: string | undefined;

  if (answer.selectedIndex !== undefined && question.correctIndex !== null) {
    // Multiple choice: binary correct/wrong
    isCorrect = answer.selectedIndex === question.correctIndex;
    score = isCorrect ? 1.0 : 0.0;
  } else if (answer.text !== undefined) {
    // Text answer: AI-powered grading with partial credit
    const gradeResult = await gradeSessionTextAnswer(
      question.questionText,
      question.correctAnswer,
      answer.text,
    );
    score = gradeResult.score;
    gradingFeedback = gradeResult.feedback;
    isCorrect = score >= CORRECT_THRESHOLD;
  }

  // Update question (now includes score)
  await db.sessionQuestion.update({
    where: { id: questionId },
    data: {
      studentAnswer: answer.text ?? String(answer.selectedIndex ?? ""),
      selectedIndex: answer.selectedIndex ?? null,
      isCorrect,
      score,
      confidenceBefore: answer.confidence,
      timeToAnswerMs: answer.timeMs,
      answeredAt: new Date(),
    },
  });

  // Record to gamification pipeline
  try {
    await recordScoredPracticeResponse({
      studentId,
      courseId: session.courseId,
      missionId: session.missionId ?? undefined,
      questionPrompt: question.questionText,
      questionType: question.options ? "MULTIPLE_CHOICE" : "SHORT_ANSWER",
      difficulty: question.difficulty,
      answer: answer.selectedIndex ?? answer.text ?? "",
      isCorrect,
      confidenceLevel: answer.confidence,
      topicName: session.topicName,
    });
  } catch { /* non-critical */ }

  // XP — scales with score for text answers, binary for MC
  let xpEarned = 0;
  if (score !== null && score > 0) {
    xpEarned = Math.round(XP_CORRECT_ANSWER * score);
    if (xpEarned > 0) {
      await awardXp(studentId, session.courseId, xpEarned, "Session answer", sessionId);
    }
  }

  // ── Bidirectional difficulty adaptation ──────────────────────────────
  //
  // Old logic: 2 consecutive correct → increment. Never decrements.
  // New logic:
  //   UP:   2 correct + high confidence → increment
  //   DOWN: 2 wrong OR 1 wrong + low confidence → decrement
  // Floor: EASY. Ceiling: HARD. Cross-phase REPAIR handles deeper regression.
  const newConsCorrect = isCorrect ? session.consecutiveCorrect + 1 : 0;
  const newConsWrong = isCorrect ? 0 : session.consecutiveWrong + 1;
  const isHighConf = answer.confidence >= 4;
  const isLowConf = answer.confidence <= 2;

  let newDifficulty = session.currentDifficulty;
  // Upward — 2 consecutive correct with confidence
  if (isCorrect && newConsCorrect >= 2 && isHighConf) {
    if (newDifficulty === "EASY") newDifficulty = "MEDIUM";
    else if (newDifficulty === "MEDIUM") newDifficulty = "HARD";
  }
  // Downward — 2 consecutive wrong, or 1 wrong + low confidence
  if (!isCorrect && (newConsWrong >= 2 || isLowConf)) {
    if (newDifficulty === "HARD") newDifficulty = "MEDIUM";
    else if (newDifficulty === "MEDIUM") newDifficulty = "EASY";
  }

  // Determine next phase
  const { nextPhase, repairExplanation } = await determineNextPhase(
    session, question, isCorrect, newConsCorrect, newConsWrong,
  );

  await db.studySession.update({
    where: { id: sessionId },
    data: {
      consecutiveCorrect: isCorrect && newConsCorrect >= 2 ? 0 : newConsCorrect,
      consecutiveWrong: !isCorrect && newConsWrong >= 2 ? 0 : newConsWrong,
      currentDifficulty: newDifficulty,
      currentPhase: nextPhase,
      repairCount: question.repairTriggered ? session.repairCount + 1 : session.repairCount,
    },
  });

  // Calibration feedback
  let calibrationFeedback: AnswerFeedback["calibrationFeedback"];
  if (isCorrect && answer.confidence <= 2) {
    calibrationFeedback = { label: "More confident than you think!", message: "You got it right — trust yourself more." };
  } else if (!isCorrect && answer.confidence >= 4) {
    calibrationFeedback = { label: "Overconfident", message: "You felt sure, but this was wrong. We'll revisit it." };
  }

  const allQs = await db.sessionQuestion.findMany({ where: { sessionId } });
  const nextQuestion = await getNextUnanswered(sessionId);

  return {
    isCorrect,
    score: score ?? undefined,
    correctIndex: question.correctIndex ?? undefined,
    correctAnswer: question.correctAnswer,
    explanation: gradingFeedback ?? question.explanation ?? undefined,
    nextPhase,
    repairExplanation: repairExplanation ?? undefined,
    xpEarned,
    calibrationFeedback,
    nextQuestion,
    progress: buildProgress({ currentPhase: nextPhase, consecutiveCorrect: newConsCorrect }, allQs),
  };
}

// ─── Phase transition logic ─────────────────────────────────────────────────

async function determineNextPhase(
  session: {
    id: string; currentPhase: string; studentId: string; courseId: string;
    topicName: string; currentDifficulty: string; repairCount: number; masteryAttempts: number;
  },
  question: { phase: string },
  isCorrect: boolean,
  consCorrect: number,
  consWrong: number,
): Promise<{ nextPhase: SessionPhase; repairExplanation?: string }> {
  const sessionId = session.id;

  // Count answered questions in current phase
  const phaseAnswered = await db.sessionQuestion.count({
    where: { sessionId, phase: question.phase as never, studentAnswer: { not: null } },
  });
  const phaseUnanswered = await db.sessionQuestion.count({
    where: { sessionId, phase: question.phase as never, studentAnswer: null },
  });

  // If there are still unanswered questions in current phase, stay
  if (phaseUnanswered > 0) {
    return { nextPhase: session.currentPhase as SessionPhase };
  }

  // Phase-specific transitions
  switch (question.phase) {
    case "LEARN_CHECK": {
      // After all quick-check questions answered
      const allCorrect = await db.sessionQuestion.count({
        where: { sessionId, phase: "LEARN_CHECK", isCorrect: false },
      });
      if (allCorrect === 0) {
        // All correct — go to practice
        await generateAndStorePracticeQuestions(session, "PRACTICE", session.currentDifficulty as "EASY" | "MEDIUM" | "HARD");
        return { nextPhase: "PRACTICE" };
      } else {
        // Some wrong — go to repair
        const explanation = await generateRepairExplanation(session);
        await generateAndStorePracticeQuestions(session, "REPAIR", "EASY");
        return { nextPhase: "REPAIR", repairExplanation: explanation };
      }
    }

    case "PRACTICE": {
      if (consWrong >= 2) {
        // Struggling — go to repair
        const explanation = await generateRepairExplanation(session);
        await generateAndStorePracticeQuestions(session, "REPAIR", "EASY");
        return { nextPhase: "REPAIR", repairExplanation: explanation };
      }
      // Done with practice — go to mastery check
      await generateMasteryCheckQuestions(session);
      return { nextPhase: "MASTERY_CHECK" };
    }

    case "REPAIR": {
      if (session.repairCount >= REPAIR_MAX) {
        // Max repairs — force mastery check
        await generateMasteryCheckQuestions(session);
        await awardXp(session.studentId, session.courseId, XP_REPAIR_COMPLETE, "Repair phase completed", sessionId);
        return { nextPhase: "MASTERY_CHECK" };
      }
      const repairWrong = await db.sessionQuestion.count({
        where: { sessionId, phase: "REPAIR", isCorrect: false },
      });
      if (repairWrong === 0) {
        // All repair correct — back to practice or mastery check
        await awardXp(session.studentId, session.courseId, XP_REPAIR_COMPLETE, "Repair phase completed", sessionId);
        await generateAndStorePracticeQuestions(session, "PRACTICE", lowerDifficulty(session.currentDifficulty));
        return { nextPhase: "PRACTICE" };
      }
      // Still struggling — generate more repair questions
      const totalRepair = await db.sessionQuestion.count({ where: { sessionId, phase: "REPAIR" } });
      if (totalRepair < REPAIR_MAX) {
        const existing = await db.sessionQuestion.count({ where: { sessionId } });
        const qs = await generateQuestionsWithFallback(session.studentId, session.courseId, session.topicName, 1, "EASY");
        if (qs.length > 0) await storeQuestions(sessionId, "REPAIR", qs.slice(0, 1), existing);
        return { nextPhase: "REPAIR" };
      }
      await generateMasteryCheckQuestions(session);
      await awardXp(session.studentId, session.courseId, XP_REPAIR_COMPLETE, "Repair phase completed", sessionId);
      return { nextPhase: "MASTERY_CHECK" };
    }

    case "MASTERY_CHECK": {
      // Check pass condition: ≥2/3 correct AND hard question correct
      const mcQuestions = await db.sessionQuestion.findMany({
        where: { sessionId, phase: "MASTERY_CHECK" },
        orderBy: { sortOrder: "asc" },
      });
      const mcCorrect = mcQuestions.filter((q) => q.isCorrect === true).length;
      const hardQ = mcQuestions.find((q) => q.difficulty === "HARD");
      const hardCorrect = hardQ?.isCorrect === true;
      const passed = mcCorrect >= 2 && (hardCorrect || !hardQ);

      if (passed) {
        return { nextPhase: "COMPLETE" };
      }

      // Failed — can retry?
      if (session.masteryAttempts < MAX_MASTERY_ATTEMPTS - 1) {
        await db.studySession.update({
          where: { id: sessionId },
          data: { masteryAttempts: session.masteryAttempts + 1 },
        });
        // Generate repair + new mastery check
        const explanation = await generateRepairExplanation(session);
        await generateAndStorePracticeQuestions(session, "REPAIR", "EASY");
        return { nextPhase: "REPAIR", repairExplanation: explanation };
      }

      // Max attempts exhausted — complete anyway
      return { nextPhase: "COMPLETE" };
    }

    default:
      return { nextPhase: session.currentPhase as SessionPhase };
  }
}

function lowerDifficulty(d: string): "EASY" | "MEDIUM" | "HARD" {
  if (d === "HARD") return "MEDIUM";
  return "EASY";
}

/** Generate questions with pipeline, falling back to direct MC generation. */
async function generateQuestionsWithFallback(
  studentId: string,
  courseId: string,
  topicName: string,
  count: number,
  difficulty: "EASY" | "MEDIUM" | "HARD",
): Promise<PracticeQuestion[]> {
  // ── Error-targeting: surface what this student struggles with ─────────
  // getDominantErrorPatterns is cheap (single DB query) and gives the
  // generator a constraint that makes questions target the student's
  // actual weakness instead of random recall.
  let errorContext: string | undefined;
  try {
    const patterns = await getDominantErrorPatterns(studentId, courseId, { limit: 2 });
    const topicPatterns = patterns.filter((p) =>
      p.topicName.toLowerCase() === topicName.toLowerCase()
    );
    if (topicPatterns.length > 0) {
      const desc = describeErrorPattern(topicPatterns[0]);
      errorContext = `STUDENT ERROR PATTERN on "${topicName}": ${topicPatterns[0].errorType} (${topicPatterns[0].count} recent errors). ${desc.practiceFocus} Generate at least ${Math.min(count, 2)} of ${count} questions specifically targeting this error type.`;
    }
  } catch { /* non-critical — proceed without error context */ }

  // Try existing pipeline first
  try {
    const raw = await generateTopicPractice(studentId, courseId, topicName, count, difficulty, errorContext);
    const valid = normalizeQuestions(raw);
    if (valid.length > 0) return valid;
  } catch { /* pipeline failed */ }

  // Fallback: generate MC questions directly
  try {
    const fallback = await generateFallbackQuestions(topicName, count, difficulty);
    return normalizeQuestions(fallback);
  } catch { /* fallback also failed */ }

  return [];
}

async function generateAndStorePracticeQuestions(
  session: { id: string; studentId: string; courseId: string; topicName: string },
  phase: "PRACTICE" | "REPAIR",
  difficulty: "EASY" | "MEDIUM" | "HARD",
) {
  const existing = await db.sessionQuestion.count({ where: { sessionId: session.id } });
  const count = phase === "REPAIR" ? 2 : PRACTICE_TARGET;
  const qs = await generateQuestionsWithFallback(session.studentId, session.courseId, session.topicName, count, difficulty);
  if (qs.length > 0) {
    await storeQuestions(session.id, phase === "REPAIR" ? "REPAIR" : "PRACTICE", qs.slice(0, count), existing);
  }
}

async function generateMasteryCheckQuestions(
  session: { id: string; studentId: string; courseId: string; topicName: string },
) {
  const existing = await db.sessionQuestion.count({ where: { sessionId: session.id } });
  // Generate 3 mixed-difficulty questions in one shot for efficiency
  const qs = await generateFallbackQuestions(session.topicName, 3, "MEDIUM");
  // Assign difficulty labels: first=EASY, second=MEDIUM, third=HARD
  const labeled = normalizeQuestions(qs).slice(0, 3).map((q, i) => ({
    ...q,
    difficulty: (["EASY", "MEDIUM", "HARD"] as const)[i] ?? "MEDIUM",
  }));
  if (labeled.length > 0) {
    await storeQuestions(session.id, "MASTERY_CHECK", labeled, existing);
  }
}

async function generateRepairExplanation(
  session: { topicName: string },
): Promise<string> {
  const ai = getAIProvider();
  try {
    const raw = await ai.generateText({
      messages: [
        { role: "system", content: "You are an encouraging tutor helping a struggling student. Be warm and brief." },
        {
          role: "user",
          content: `The student is struggling with "${session.topicName}". Write 2-3 sentences that:
1. Acknowledge the difficulty without being condescending
2. Reteach the core idea in the simplest possible terms
3. Point out the most common confusion

Keep it under 100 words. No markdown formatting.`,
        },
      ],
      maxTokens: 200,
      temperature: 0.4,
    });
    return raw ?? "Let's take another look at this concept from a different angle.";
  } catch {
    return "Let's take another look at this concept from a different angle.";
  }
}

// ─── GET EXPLANATION ────────────────────────────────────────────────────────

export async function getExplanation(
  sessionId: string,
  studentId: string,
  type: "simpler" | "from_notes",
): Promise<ExplainResponse> {
  const session = await db.studySession.findUniqueOrThrow({ where: { id: sessionId } });
  if (session.studentId !== studentId) throw new Error("Unauthorized");

  const learnContent = session.learnContent as LearnContent | null;

  if (type === "from_notes") {
    return {
      explanation: learnContent?.sourceGrounding ?? "No specific course material notes available for this topic.",
      anchors: learnContent?.materialAnchors ?? [],
    };
  }

  // "simpler" — regenerate at a lower reading level
  const ai = getAIProvider();
  try {
    const raw = await ai.generateText({
      messages: [
        { role: "system", content: "You explain things simply, like talking to a friend. No jargon. Short sentences." },
        {
          role: "user",
          content: `Explain "${session.topicName}" in the simplest possible way. Use an analogy if helpful. Keep it under 80 words.`,
        },
      ],
      maxTokens: 200,
      temperature: 0.5,
    });
    return { explanation: raw ?? "Let me try a different approach..." };
  } catch {
    return { explanation: "Let me try a different approach..." };
  }
}

// ─── COMPLETE SESSION ───────────────────────────────────────────────────────

export async function completeSession(
  sessionId: string,
  studentId: string,
): Promise<SessionResult> {
  const session = await db.studySession.findUniqueOrThrow({
    where: { id: sessionId },
    include: { questions: { orderBy: { sortOrder: "asc" } } },
  });
  if (session.studentId !== studentId) throw new Error("Unauthorized");
  if (session.status === "COMPLETED") {
    return session.result as unknown as SessionResult;
  }

  const answered = session.questions.filter((q) => q.studentAnswer !== null);
  const correct = answered.filter((q) => q.isCorrect === true);
  const accuracy = answered.length > 0 ? correct.length / answered.length : 0;

  // Check mastery check result
  const mcQuestions = session.questions.filter((q) => q.phase === "MASTERY_CHECK" && q.studentAnswer !== null);
  const mcCorrect = mcQuestions.filter((q) => q.isCorrect === true).length;
  const hardQ = mcQuestions.find((q) => q.difficulty === "HARD");
  const masteryCheckPassed = mcCorrect >= 2 && (hardQ?.isCorrect === true || !hardQ);

  // Calculate new mastery score
  const masteryBefore = session.masteryBefore ?? 0;
  let masteryAfter = masteryBefore;
  if (masteryCheckPassed) {
    masteryAfter = Math.min(100, Math.max(masteryBefore + 20, accuracy * 100));
  } else {
    masteryAfter = Math.min(100, masteryBefore + accuracy * 10);
  }

  // Build phase results
  const phaseGroups = new Map<string, { asked: number; correct: number }>();
  for (const q of answered) {
    const group = phaseGroups.get(q.phase) ?? { asked: 0, correct: 0 };
    group.asked++;
    if (q.isCorrect) group.correct++;
    phaseGroups.set(q.phase, group);
  }
  const phases = Array.from(phaseGroups.entries()).map(([phase, data]) => ({
    phase,
    questionsAsked: data.asked,
    correctCount: data.correct,
  }));

  // Confidence calibration
  const withConfidence = answered.filter((q) => q.confidenceBefore !== null);
  const avgBefore = withConfidence.length > 0
    ? withConfidence.reduce((s, q) => s + (q.confidenceBefore ?? 0), 0) / withConfidence.length
    : 0;

  // Time
  const timeSpentSeconds = session.startedAt
    ? Math.round((Date.now() - new Date(session.startedAt).getTime()) / 1000)
    : 0;

  // Total XP for session (mastery pass bonus)
  let totalXp = 0;
  if (masteryCheckPassed) {
    totalXp += XP_MASTERY_PASS;
    await awardXp(studentId, session.courseId, XP_MASTERY_PASS, "Mastery check passed", sessionId);
  }

  const repairTriggered = session.repairCount > 0;

  const result: SessionResult = {
    totalQuestions: answered.length,
    correctCount: correct.length,
    accuracy: Math.round(accuracy * 100),
    masteryBefore,
    masteryAfter: Math.round(masteryAfter),
    masteryDelta: Math.round(masteryAfter - masteryBefore),
    xpEarned: totalXp,
    repairTriggered,
    masteryCheckPassed,
    phases,
    confidenceCalibration: { avgBefore, avgAfter: 0 },
    timeSpentSeconds,
  };

  // Update session
  await db.studySession.update({
    where: { id: sessionId },
    data: {
      status: "COMPLETED",
      currentPhase: "COMPLETE",
      completedAt: new Date(),
      masteryAfter,
      result: result as object,
    },
  });

  // Update mastery in DB
  try {
    await db.topicMastery.updateMany({
      where: {
        studentId,
        topic: { courseId: session.courseId, name: session.topicName },
      },
      data: {
        score: masteryAfter,
        level: masteryAfter >= 85 ? "MASTERED" : masteryAfter >= 60 ? "PROFICIENT" : masteryAfter >= 40 ? "DEVELOPING" : "BEGINNING",
        lastAssessedAt: new Date(),
        responseCount: { increment: answered.length },
      },
    });
  } catch { /* topic mastery row may not exist yet */ }

  // Record streak
  try { await recordActivity(studentId, session.courseId); } catch { /* non-critical */ }

  // Mark study plan stale
  try {
    await markStudyPlansStaleForStudent(studentId, session.courseId, "mastery_shifted", sessionId);
  } catch { /* non-critical */ }

  // Complete linked mission + adaptive re-ranking
  if (session.missionId) {
    try {
      const mission = await db.studyMission.findUnique({
        where: { id: session.missionId },
        select: { id: true, planId: true, type: true, priority: true },
      });

      if (mission) {
        const masteryDelta = masteryAfter - masteryBefore;

        if (masteryDelta >= 15) {
          // Strong improvement — mission done, deprioritize topic.
          await db.studyMission.update({
            where: { id: mission.id },
            data: { status: "COMPLETED", completedAt: new Date() },
          });
        } else if (masteryDelta < 5) {
          // Minimal improvement — escalate. Switch type if appropriate.
          const escalatedType =
            mission.type === "PRACTICE_DRILL"
              ? "MISCONCEPTION_CORRECTION"
              : mission.type === "MISCONCEPTION_CORRECTION"
                ? "REASSESSMENT"
                : mission.type;
          await db.studyMission.update({
            where: { id: mission.id },
            data: {
              status: "PENDING",
              type: escalatedType,
              priority: Math.max(1, mission.priority - 1), // lower number = higher priority
            },
          });
        } else {
          // Moderate improvement — mark complete normally.
          await db.studyMission.update({
            where: { id: mission.id },
            data: { status: "COMPLETED", completedAt: new Date() },
          });
        }

        // Mark items complete regardless.
        await db.studyMissionItem.updateMany({
          where: { missionId: session.missionId, isCompleted: false },
          data: { isCompleted: true, completedAt: new Date() },
        });

        // ── Spaced repetition: schedule a REVIEW mission ──────────────
        // The interval scales with mastery level:
        //   MASTERED: 14 days, PROFICIENT: 7, DEVELOPING: 3, BEGINNING: 1
        const reviewIntervalDays =
          masteryAfter >= 85 ? 14 : masteryAfter >= 60 ? 7 : masteryAfter >= 40 ? 3 : 1;
        const scheduledAt = new Date(Date.now() + reviewIntervalDays * 24 * 60 * 60 * 1000);

        try {
          await db.studyMission.create({
            data: {
              planId: mission.planId,
              type: "REVIEW",
              topicName: session.topicName,
              title: `Review: ${session.topicName}`,
              description: `Reinforcement session scheduled ${reviewIntervalDays} day${reviewIntervalDays === 1 ? "" : "s"} after your last practice. Keeps mastery from decaying.`,
              status: "PENDING",
              // Reviews are lower priority than active learning missions.
              priority: 90,
              scheduledAt,
            },
          });
        } catch { /* non-critical — duplicate or plan already archived */ }

        // Re-rank remaining pending missions: boost stale ones.
        try {
          const pendingMissions = await db.studyMission.findMany({
            where: {
              planId: mission.planId,
              status: "PENDING",
              id: { not: session.missionId },
            },
            select: { id: true, priority: true, createdAt: true },
          });
          for (const m of pendingMissions) {
            const ageDays = (Date.now() - m.createdAt.getTime()) / (1000 * 60 * 60 * 24);
            // Stale missions (>3 days old) get a priority bump.
            if (ageDays > 3 && m.priority > 5) {
              await db.studyMission.update({
                where: { id: m.id },
                data: { priority: Math.max(1, m.priority - Math.floor(ageDays / 3)) },
              });
            }
          }
        } catch { /* non-critical */ }
      }
    } catch { /* mission may already be completed */ }
  }

  // Log event
  await logEvent({
    type: "SESSION_COMPLETED",
    userId: studentId,
    courseId: session.courseId,
    payload: {
      sessionId,
      topicName: session.topicName,
      passed: masteryCheckPassed,
      accuracy: result.accuracy,
      masteryDelta: result.masteryDelta,
    },
  });

  return result;
}

// ─── ABANDON SESSION ────────────────────────────────────────────────────────

export async function abandonSession(
  sessionId: string,
  studentId: string,
): Promise<void> {
  const session = await db.studySession.findUniqueOrThrow({ where: { id: sessionId } });
  if (session.studentId !== studentId) throw new Error("Unauthorized");
  if (session.status !== "ACTIVE") return;

  await db.studySession.update({
    where: { id: sessionId },
    data: { status: "ABANDONED", completedAt: new Date() },
  });

  await logEvent({
    type: "SESSION_ABANDONED",
    userId: studentId,
    courseId: session.courseId,
    payload: { sessionId, topicName: session.topicName, phase: session.currentPhase },
  });
}

// ─── GET SESSION STATE (for resume) ─────────────────────────────────────────

export { buildSessionState };
