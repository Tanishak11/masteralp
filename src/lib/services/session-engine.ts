/**
 * session-engine.ts — Mastery Path Adaptive Loop (legacy v1/v2)
 *
 * @deprecated Phase 10e.7 — Replaced by `session-engine-v3.ts` for
 *   new sessions (sessionVersion === 3). This module continues to
 *   serve legacy in-progress sessions; the v3 engine *bridges* to
 *   `answerQuestion` and `startSession` from this file in P10e.6 for
 *   grading + BKT updates, so the file stays alive until that
 *   bridging is replaced with native block-driven question selection
 *   in a follow-up phase. Do not add new features here — extend the
 *   v3 engine.
 *
 * WARMUP → TEACH → GUIDED_PRACTICE → MIXED_CHALLENGE → BOSS_CHECK → REFLECTION → COMPLETE
 *
 * RESCUE can trigger between any phase when consecutiveWrong >= 2.
 *
 * Key pedagogical principles:
 *   - Retrieval before review (WARMUP pulls from decaying old concepts)
 *   - Worked examples with fading support (TEACH)
 *   - Process-focused hints (GUIDED_PRACTICE)
 *   - Interleaving across adjacent concepts (MIXED_CHALLENGE)
 *   - Transfer to novel context (BOSS_CHECK)
 *   - Self-regulated learning support (REFLECTION)
 *   - Rescue mode on struggle (contrast example → misconception → retry)
 *
 * Every question is graded server-side. Correct answers never leave the DB
 * until after the student has answered.
 */

import { db } from "@/lib/db";
import { getAIProvider } from "@/lib/ai/provider";
import { generateTopicPractice, findCourseMaterials } from "@/lib/services/study-plan";
import { getDominantErrorPatterns, describeErrorPattern } from "@/lib/services/error-targeting";
import { resolveAnchorsForTopics, type MaterialAnchor } from "@/lib/services/material-grounding";
import { recordScoredPracticeResponse, awardXp } from "@/lib/services/gamification-scoring";
import { recordActivity } from "@/lib/services/streaks";
import { markStudyPlansStaleForStudent } from "@/lib/services/study-plan-freshness";
import { logEvent } from "@/lib/services/events";
import { logger } from "@/lib/logger";
import { getFragileConcepts, computeOptimalInterval } from "@/lib/services/forgetting-risk";
import { selectInterleavingCandidates } from "@/lib/services/interleaving";
import type {
  SessionState,
  SessionPhase,
  SessionProgress,
  AnswerFeedback,
  SessionResult,
  SessionQuestionPublic,
  LearnContent,
  TeachContent,
  RescueContent,
  ReflectionData,
  MaterialAnchorPublic,
  ExplainResponse,
} from "@/lib/types/session";
import type { PracticeQuestion } from "@/lib/types/study-plan";
import type { MasterySnapshot } from "@/lib/types/mastery";
import {
  SessionPhaseEnum as PrismaPhase,
  SessionQuestionPhase as PrismaQPhase,
} from "@/generated/prisma/enums";

// ─── Constants ────────────────────────────────────────────────────────────

const XP_LEARN_COMPLETE = 10;
const XP_CORRECT_ANSWER = 5;
const XP_MASTERY_PASS = 25;
const XP_RESCUE_COMPLETE = 15;
const XP_WARMUP_BONUS = 3;
const XP_BOSS_PASS = 20;
const XP_REFLECTION = 5;

const WARMUP_COUNT = 2;
const GUIDED_PRACTICE_COUNT = 4;
const MIXED_CHALLENGE_PRIMARY = 2;
const MIXED_CHALLENGE_INTERLEAVE = 2;
const BOSS_CHECK_COUNT = 1;
const RESCUE_MAX = 4;
const CORRECT_THRESHOLD = 0.7;

// How many consecutive wrongs trigger Rescue mode
const RESCUE_TRIGGER = 2;

// ─── Phase ordering ───────────────────────────────────────────────────────

const MASTERY_PATH_PHASES: SessionPhase[] = [
  "WARMUP",
  "TEACH",
  "GUIDED_PRACTICE",
  "MIXED_CHALLENGE",
  "BOSS_CHECK",
  "REFLECTION",
  "COMPLETE",
];

// ─── Helpers ──────────────────────────────────────────────────────────────

function toPublicQuestion(q: {
  id: string;
  phase: string;
  questionText: string;
  questionType?: string | null;
  options: unknown;
  difficulty: string;
  sortOrder: number;
  hint?: string | null;
  sourceTopicName?: string | null;
  /// Phase 18 — extended-type fields. The redactor below strips
  /// answer-key info before sending to the client.
  extendedType?: string | null;
  sandboxConfig?: unknown;
}): SessionQuestionPublic {
  return {
    id: q.id,
    phase: q.phase as SessionQuestionPublic["phase"],
    questionText: q.questionText,
    questionType: q.questionType ?? undefined,
    options: (q.options as string[] | null) ?? undefined,
    difficulty: q.difficulty,
    sortOrder: q.sortOrder,
    hint: q.hint ?? undefined,
    sourceTopicName: q.sourceTopicName ?? undefined,
    extendedType: (q.extendedType ?? null) as SessionQuestionPublic["extendedType"],
    sandboxConfigPublic: redactSandboxConfig(q.sandboxConfig),
  };
}

/**
 * Phase 18 — produce the client-safe view of `Question.sandboxConfig`.
 * Strips test-case `expectedStdout` / `expectedReturn` and the
 * `expectedExpression` so the student doesn't get the answer key. Keeps
 * everything the editor + UI actually need (language, starter code,
 * variables, criteria).
 */
function redactSandboxConfig(
  raw: unknown,
): import("@/lib/types/session").PublicSandboxConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const config = raw as { kind?: string };
  switch (config.kind) {
    case "code": {
      const c = raw as {
        language: "python" | "javascript";
        starterCode: string | null;
        testCases: { name: string }[];
        timeLimitMs: number;
      };
      return {
        kind: "code",
        language: c.language,
        starterCode: c.starterCode ?? null,
        testCaseNames: c.testCases.map((t) => t.name),
        timeLimitMs: c.timeLimitMs,
      };
    }
    case "math": {
      const c = raw as { variables: string[]; timeLimitMs: number };
      return {
        kind: "math",
        variables: c.variables,
        timeLimitMs: c.timeLimitMs,
      };
    }
    case "proof":
      return { kind: "proof" };
    case "open_response": {
      const c = raw as {
        criteria: { name: string; description: string; maxScore: number }[];
      };
      return { kind: "open_response", criteria: c.criteria };
    }
    default:
      return null;
  }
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

function buildPhaseProgress(currentPhase: SessionPhase): SessionProgress["phaseProgress"] {
  const phases = MASTERY_PATH_PHASES;
  const idx = phases.indexOf(currentPhase);
  const result: Record<string, "pending" | "active" | "completed" | "skipped"> = {};
  for (let i = 0; i < phases.length; i++) {
    if (i < idx) result[phases[i]] = "completed";
    else if (i === idx) result[phases[i]] = "active";
    else result[phases[i]] = "pending";
  }
  // RESCUE is a special phase — only mark if triggered
  result["RESCUE"] = currentPhase === "RESCUE" ? "active" : "pending";
  return result;
}

function buildProgress(
  session: { currentPhase: string; consecutiveCorrect: number },
  questions: Array<{ isCorrect: boolean | null; studentAnswer: string | null }>,
): SessionProgress {
  const answered = questions.filter((q) => q.studentAnswer !== null);
  const correct = answered.filter((q) => q.isCorrect === true);
  const totalExpected = WARMUP_COUNT + GUIDED_PRACTICE_COUNT +
    MIXED_CHALLENGE_PRIMARY + MIXED_CHALLENGE_INTERLEAVE + BOSS_CHECK_COUNT;
  return {
    questionsAnswered: answered.length,
    questionsCorrect: correct.length,
    currentStreak: session.consecutiveCorrect,
    phaseProgress: buildPhaseProgress(session.currentPhase as SessionPhase),
    estimatedRemainingQuestions: Math.max(0, totalExpected - answered.length),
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
  const phase = session.currentPhase as SessionPhase;

  return {
    id: session.id,
    topicName: session.topicName,
    courseId: session.courseId,
    status: session.status as SessionState["status"],
    currentPhase: phase,
    currentDifficulty: session.currentDifficulty as SessionState["currentDifficulty"],
    sessionVersion: (session as Record<string, unknown>).sessionVersion as number ?? 2,
    learnContent:
      phase === "LEARN"
        ? ((session.learnContent as LearnContent | null) ?? undefined)
        : undefined,
    teachContent:
      phase === "TEACH"
        ? ((session.learnContent as TeachContent | null) ?? undefined)
        : undefined,
    rescueContent:
      phase === "RESCUE"
        ? (((session as Record<string, unknown>).rescueContent as RescueContent | null) ?? undefined)
        : undefined,
    warmupSummary:
      phase === "WARMUP"
        ? `Reviewing ${WARMUP_COUNT} concepts from earlier material to strengthen memory.`
        : undefined,
    reflectionPrompts:
      phase === "REFLECTION"
        ? [
            "What was the hardest part of this session?",
            "Would you like to repeat this topic or move on?",
            "How would you explain this concept to a classmate?",
          ]
        : undefined,
    currentQuestion: nextQ ? toPublicQuestion(nextQ) : undefined,
    progress: buildProgress(session, session.questions),
    result:
      session.status === "COMPLETED"
        ? ((session.result as unknown as SessionResult) ?? undefined)
        : undefined,
  };
}

// ─── Question normalization ───────────────────────────────────────────────

/// Phase 10e P10e.6 follow-up — exported so `session-engine-v3` can
/// reuse the same question normalization + storage primitives without
/// duplicating the JSON shape parsing.
export function normalizeQuestions(questions: PracticeQuestion[]): PracticeQuestion[] {
  return questions.filter((q) => {
    if (!q.prompt || q.prompt.length < 10) return false;
    if (q.options && q.options.length >= 2) {
      if (q.correctIndex == null || q.correctIndex < 0 || q.correctIndex >= q.options.length)
        return false;
      return true;
    }
    if (q.correctAnswer && q.correctAnswer.trim().length > 0) return true;
    return false;
  });
}

/** Generate a mix of MC + short-answer questions via AI. Exported for v3 selectors. */
export async function generateFallbackQuestions(
  topicName: string,
  count: number,
  difficulty: "EASY" | "MEDIUM" | "HARD",
  opts?: { withHints?: boolean; transferContext?: boolean; sourceTopicName?: string },
): Promise<PracticeQuestion[]> {
  const ai = getAIProvider();
  const requestCount = Math.max(count, 3);
  const mcCount = Math.ceil(requestCount / 2);
  const saCount = requestCount - mcCount;

  let extraInstructions = "";
  if (opts?.withHints) {
    extraInstructions += `\nFor each question, also include a "hint" field: a process hint that reveals the first step of the solution approach (NOT the answer itself). Example: "Start by identifying the base case."`;
  }
  if (opts?.transferContext) {
    extraInstructions += `\nThese are TRANSFER questions. Each question MUST apply the concept to a real-world scenario or context the student has NOT seen in textbook examples. Test whether they can use the concept in a novel situation, not just recall it.`;
  }

  const raw = await ai.generateText({
    messages: [
      {
        role: "system",
        content:
          "You generate quiz questions. Output valid JSON only. No markdown fences.",
      },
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
${extraInstructions}

Example:
[
  {"type":"MULTIPLE_CHOICE","prompt":"What is...?","options":["A","B","C","D"],"correctIndex":0,"explanation":"Because...","difficulty":"${difficulty}"}
]`,
      },
    ],
    maxTokens: 2500,
    temperature: 0.4,
    json: true,
  });

  try {
    const parsed = JSON.parse(raw ?? "[]");
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed?.questions
        ? parsed.questions
        : [];
    return arr.map((q: Record<string, unknown>) => {
      const isShortAnswer =
        q.type === "SHORT_ANSWER" || (!q.options && q.correctAnswer);
      const base = {
        topic: opts?.sourceTopicName ?? topicName,
        difficulty: (q.difficulty as "EASY" | "MEDIUM" | "HARD") ?? difficulty,
        rationale: "",
        explanation: String(q.explanation ?? ""),
      };
      if (isShortAnswer) {
        return {
          ...base,
          type: "SHORT_ANSWER" as const,
          prompt: String(q.prompt ?? q.question ?? ""),
          correctAnswer: String(q.correctAnswer ?? q.correct_answer ?? ""),
        };
      }
      return {
        ...base,
        type: "MULTIPLE_CHOICE" as const,
        prompt: String(q.prompt ?? q.question ?? ""),
        options: Array.isArray(q.options)
          ? q.options.map(String)
          : Array.isArray(q.choices)
            ? (q.choices as unknown[]).map(String)
            : [],
        correctIndex:
          typeof q.correctIndex === "number"
            ? q.correctIndex
            : typeof q.correct_index === "number"
              ? q.correct_index
              : typeof q.answer === "number"
                ? q.answer
                : 0,
      };
    });
  } catch {
    return [];
  }
}

export async function storeQuestions(
  sessionId: string,
  phase: string,
  questions: PracticeQuestion[],
  startOrder: number,
  opts?: { hints?: string[]; sourceTopicNames?: string[] },
): Promise<void> {
  const valid = normalizeQuestions(questions);
  if (valid.length === 0) return;
  const data = valid.map((q, i) => ({
    sessionId,
    phase: phase as unknown as PrismaQPhase,
    questionText: q.prompt,
    questionType: q.type ?? null,
    options: q.options ?? undefined,
    correctAnswer: q.correctAnswer ?? q.options?.[q.correctIndex ?? 0] ?? "",
    correctIndex: q.correctIndex ?? null,
    explanation: q.explanation ?? null,
    difficulty: q.difficulty ?? "MEDIUM",
    sortOrder: startOrder + i,
    hint: opts?.hints?.[i] ?? null,
    sourceTopicName: opts?.sourceTopicNames?.[i] ?? null,
  }));
  await db.sessionQuestion.createMany({ data });
}

// ─── Generate questions with error-targeting fallback ─────────────────────

export async function generateQuestionsWithFallback(
  studentId: string,
  courseId: string,
  topicName: string,
  count: number,
  difficulty: "EASY" | "MEDIUM" | "HARD",
  opts?: { withHints?: boolean; transferContext?: boolean },
): Promise<PracticeQuestion[]> {
  let errorContext: string | undefined;
  try {
    const patterns = await getDominantErrorPatterns(studentId, courseId, {
      limit: 2,
    });
    const topicPatterns = patterns.filter(
      (p) => p.topicName.toLowerCase() === topicName.toLowerCase(),
    );
    if (topicPatterns.length > 0) {
      const desc = describeErrorPattern(topicPatterns[0]);
      errorContext = `STUDENT ERROR PATTERN on "${topicName}": ${topicPatterns[0].errorType} (${topicPatterns[0].count} recent errors). ${desc.practiceFocus} Generate at least ${Math.min(count, 2)} of ${count} questions specifically targeting this error type.`;
    }
  } catch {
    /* non-critical */
  }

  try {
    const raw = await generateTopicPractice(
      studentId,
      courseId,
      topicName,
      count,
      difficulty,
      errorContext,
    );
    const valid = normalizeQuestions(raw);
    if (valid.length > 0) return valid;
  } catch {
    /* pipeline failed */
  }

  try {
    const fallback = await generateFallbackQuestions(topicName, count, difficulty, opts);
    return normalizeQuestions(fallback);
  } catch {
    /* fallback also failed */
  }

  return [];
}

/** Safely convert a worked example value (string or object) to string. */
function stringifyWorkedExample(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const parts: string[] = [];
    if (obj.problem) parts.push(String(obj.problem));
    if (Array.isArray(obj.steps)) parts.push(...obj.steps.map(String));
    if (Array.isArray(obj.blanks)) {
      parts.push("\nFill in the blanks:");
      parts.push(...obj.blanks.map(String));
    }
    return parts.join("\n\n") || JSON.stringify(value, null, 2);
  }
  return String(value);
}

// ─── Generate teach content (with worked examples) ────────────────────────

async function generateTeachContent(
  topicName: string,
  anchors: MaterialAnchor[],
): Promise<TeachContent> {
  const ai = getAIProvider();
  const anchorContext = anchors
    .slice(0, 6)
    .map(
      (a) =>
        `[${a.materialTitle} — ${a.sectionTitle ?? ""}${a.pageNumber ? `, p.${a.pageNumber}` : ""}]\n${a.snippet}`,
    )
    .join("\n\n");

  const prompt = `You are a patient, expert tutor. The student needs to learn "${topicName}".

Here are excerpts from their actual course materials:
${anchorContext || "(No specific material excerpts available — explain the concept generally.)"}

Generate a JSON object with these fields:
- "simple": A clear, concise explanation (3-4 sentences) a beginner could follow.
- "deeper": A thorough explanation (2-3 paragraphs) with technical detail.
- "whyItMatters": 1-2 sentences about why this concept is important.
- "commonMistake": The most common mistake students make and how to avoid it.
- "sourceGrounding": 1 sentence referencing which material this comes from.
- "workedExampleFull": A complete worked example showing all steps of solving a problem with this concept. Be explicit about every step.
- "workedExamplePartial": The same problem but with 2-3 key steps replaced by "___" blanks the student must fill in. Mark each blank with [BLANK: brief hint].
- "workedExampleIndependent": A similar but slightly different problem statement (no solution) for the student to solve independently.

Keep it grounded in their actual course materials. Do NOT invent information beyond what the materials cover.`;

  const raw = await ai.generateText({
    messages: [
      {
        role: "system",
        content: "You output valid JSON only. No markdown fences.",
      },
      { role: "user", content: prompt },
    ],
    maxTokens: 2500,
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
      workedExampleFull: stringifyWorkedExample(parsed.workedExampleFull),
      workedExamplePartial: stringifyWorkedExample(parsed.workedExamplePartial),
      workedExampleIndependent: stringifyWorkedExample(parsed.workedExampleIndependent),
      currentStep: "observe",
    };
  } catch {
    return {
      simple: `Let's explore ${topicName} together.`,
      deeper: "",
      whyItMatters: "",
      commonMistake: "",
      sourceGrounding: "",
      materialAnchors: anchors.slice(0, 4).map(anchorToPublic),
      workedExampleFull: "",
      workedExamplePartial: "",
      workedExampleIndependent: "",
      currentStep: "observe",
    };
  }
}

// ─── Generate rescue content ──────────────────────────────────────────────

async function generateRescueContent(
  session: {
    studentId: string;
    courseId: string;
    topicName: string;
  },
  wrongAnswer?: string,
  correctAnswer?: string,
): Promise<RescueContent> {
  const ai = getAIProvider();

  let errorPatternDesc = "";
  try {
    const patterns = await getDominantErrorPatterns(
      session.studentId,
      session.courseId,
      { limit: 1 },
    );
    const topicPattern = patterns.find(
      (p) => p.topicName.toLowerCase() === session.topicName.toLowerCase(),
    );
    if (topicPattern) {
      const desc = describeErrorPattern(topicPattern);
      errorPatternDesc = `Error pattern: ${topicPattern.errorType} — ${desc.headline}`;
    }
  } catch {
    /* non-critical */
  }

  const prompt = `The student is struggling with "${session.topicName}".
${wrongAnswer ? `Their wrong answer: "${wrongAnswer}"` : ""}
${correctAnswer ? `The correct answer: "${correctAnswer}"` : ""}
${errorPatternDesc}

Generate a JSON object with:
- "contrastExample": Side-by-side comparison showing the student's likely wrong approach vs. the correct approach. Be specific about WHERE the reasoning diverges.
- "misconceptionExplanation": 2-3 sentences explaining the specific misconception. Address WHY the wrong approach seems reasonable and WHY it fails.
- "workedExample": A complete worked example of a similar problem, showing every step clearly.
- "errorPattern": A short label for the error type (e.g., "procedural error", "conceptual confusion", "sign error").

Be warm and encouraging. Never condescend.`;

  try {
    const raw = await ai.generateText({
      messages: [
        {
          role: "system",
          content:
            "You are a patient tutor helping a struggling student. Output valid JSON only.",
        },
        { role: "user", content: prompt },
      ],
      maxTokens: 1200,
      temperature: 0.3,
      json: true,
    });

    const parsed = JSON.parse(raw ?? "{}") as Record<string, string>;
    return {
      contrastExample:
        parsed.contrastExample || "Let's compare the approaches side by side.",
      misconceptionExplanation:
        parsed.misconceptionExplanation ||
        "Let's look at this from a different angle.",
      workedExample: parsed.workedExample || "",
      errorPattern: parsed.errorPattern || "conceptual",
    };
  } catch {
    return {
      contrastExample: "Let's compare the approaches side by side.",
      misconceptionExplanation:
        "Let's look at this from a different angle.",
      workedExample: "",
      errorPattern: "unknown",
    };
  }
}

// ─── Generate transfer question for Boss Check ────────────────────────────

async function generateTransferQuestion(
  topicName: string,
  difficulty: "MEDIUM" | "HARD",
): Promise<PracticeQuestion[]> {
  return generateFallbackQuestions(topicName, 1, difficulty, {
    transferContext: true,
  });
}

// ─── START SESSION ────────────────────────────────────────────────────────

export async function startSession(
  studentId: string,
  courseId: string,
  rawTopicName: string,
  missionId?: string,
): Promise<SessionState> {
  const topicName = rawTopicName
    .replace(
      /^(Fix|Learn|Practice|Retake Prep|Correct|Review|Master):\s*/i,
      "",
    )
    .trim();

  // Idempotency: if an ACTIVE session already exists, resume it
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
    /* grounding may fail if no materials */
  }

  // ── Generate teach content (with worked examples) ──────────────────
  const teachContent = await generateTeachContent(topicName, anchors);

  // ── Generate warm-up questions from decaying old concepts ──────────
  const warmupQuestions: PracticeQuestion[] = [];
  const warmupTopicNames: string[] = [];
  try {
    const fragileConcepts = await getFragileConcepts(studentId, courseId, 0.4, 0.8);
    // Pick concepts different from the current topic
    const warmupConcepts = fragileConcepts
      .filter((c) => c.conceptName.toLowerCase() !== topicName.toLowerCase())
      .slice(0, WARMUP_COUNT);

    for (const concept of warmupConcepts) {
      const qs = await generateFallbackQuestions(concept.conceptName, 1, "EASY");
      const valid = normalizeQuestions(qs);
      if (valid.length > 0) {
        warmupQuestions.push(valid[0]);
        warmupTopicNames.push(concept.conceptName);
      }
    }
  } catch {
    /* if no fragile concepts, warmup is skipped */
  }

  // Starting difficulty based on mastery
  const startingDifficulty: "EASY" | "MEDIUM" | "HARD" =
    masteryBefore >= 60 ? "HARD" : masteryBefore >= 30 ? "MEDIUM" : "EASY";

  // Create session
  const session = await db.studySession.create({
    data: {
      studentId,
      courseId,
      topicName,
      missionId: missionId ?? null,
      status: "ACTIVE",
      currentPhase: warmupQuestions.length > 0 ? PrismaPhase.WARMUP : PrismaPhase.TEACH,
      learnContent: teachContent as object,
      masteryBefore,
      currentDifficulty: startingDifficulty,
      sessionVersion: 2,
    },
  });

  // Store warm-up questions
  if (warmupQuestions.length > 0) {
    await storeQuestions(session.id, "WARMUP", warmupQuestions, 0, {
      sourceTopicNames: warmupTopicNames,
    });
  }

  await logEvent({
    type: "SESSION_STARTED",
    userId: studentId,
    courseId,
    payload: {
      sessionId: session.id,
      topicName,
      missionId,
      sessionVersion: 2,
      warmupConcepts: warmupTopicNames,
    },
  });

  return buildSessionState(session.id);
}

// ─── ADVANCE FROM TEACH (student clicks "I understand" after Teach) ───────

export async function advanceFromLearn(
  sessionId: string,
  studentId: string,
): Promise<SessionState> {
  const session = await db.studySession.findUniqueOrThrow({
    where: { id: sessionId },
  });
  if (session.studentId !== studentId) throw new Error("Unauthorized");

  const phase = session.currentPhase;
  if (phase !== "TEACH" && phase !== "LEARN")
    throw new Error("Not in TEACH/LEARN phase");

  // Generate guided practice questions (with process hints)
  const existingCount = await db.sessionQuestion.count({
    where: { sessionId },
  });
  const qs = await generateQuestionsWithFallback(
    studentId,
    session.courseId,
    session.topicName,
    GUIDED_PRACTICE_COUNT,
    session.currentDifficulty as "EASY" | "MEDIUM" | "HARD",
    { withHints: true },
  );
  if (qs.length > 0) {
    await storeQuestions(
      sessionId,
      "GUIDED_PRACTICE",
      qs.slice(0, GUIDED_PRACTICE_COUNT),
      existingCount,
    );
  }

  await db.studySession.update({
    where: { id: sessionId },
    data: { currentPhase: PrismaPhase.GUIDED_PRACTICE },
  });

  await awardXp(
    studentId,
    session.courseId,
    XP_LEARN_COMPLETE,
    "Completed teach phase",
    sessionId,
  );

  return buildSessionState(sessionId);
}

// ─── TEXT ANSWER GRADING ──────────────────────────────────────────────────

interface TextGradeResult {
  score: number;
  feedback: string;
  /** Process-focused error analysis: where in reasoning the student went wrong. */
  processError?: string;
}

async function gradeSessionTextAnswer(
  questionText: string,
  correctAnswer: string,
  studentAnswer: string,
): Promise<TextGradeResult> {
  if (
    studentAnswer.trim().toLowerCase() === correctAnswer.trim().toLowerCase()
  ) {
    return { score: 1.0, feedback: "Perfect match." };
  }

  if (!studentAnswer.trim()) {
    return { score: 0, feedback: "No answer provided." };
  }

  try {
    const ai = getAIProvider();
    const raw = await ai.generateText({
      messages: [
        {
          role: "system",
          content: `You grade student answers. Return ONLY valid JSON: {"score": <number 0-10>, "feedback": "<1-2 sentences>", "processError": "<where in the student's reasoning they went wrong, or null if correct>"}
Score guide:
- 10: Perfect or equivalent answer
- 7-9: Correct core idea with minor omissions
- 4-6: Partially correct — shows some understanding but missing key elements
- 1-3: Mostly wrong but shows minimal relevant knowledge
- 0: Completely wrong or irrelevant
Be fair — synonyms and rephrasings should score high.
For processError: identify the specific step or assumption where the student's reasoning diverged from correct. If they're correct, set processError to null.`,
        },
        {
          role: "user",
          content: `Question: ${questionText}\nExpected answer: ${correctAnswer}\nStudent answer: ${studentAnswer}`,
        },
      ],
      maxTokens: 200,
      temperature: 0.1,
      json: true,
    });

    if (raw) {
      const parsed = JSON.parse(raw);
      const rawScore =
        typeof parsed.score === "number" ? parsed.score : 5;
      const score = Math.max(0, Math.min(1, rawScore / 10));
      return {
        score,
        feedback:
          typeof parsed.feedback === "string" ? parsed.feedback : "",
        processError:
          typeof parsed.processError === "string"
            ? parsed.processError
            : undefined,
      };
    }
  } catch (err) {
    logger.warn("AI text grading failed, using heuristic", {
      error: String(err),
    });
  }

  return heuristicGrade(correctAnswer, studentAnswer);
}

function heuristicGrade(
  correctAnswer: string,
  studentAnswer: string,
): TextGradeResult {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2);

  const expectedWords = new Set(normalize(correctAnswer));
  const studentWords = normalize(studentAnswer);

  if (expectedWords.size === 0) {
    return { score: 0.5, feedback: "Could not evaluate automatically." };
  }

  const overlap = studentWords.filter((w) => expectedWords.has(w)).length;
  const ratio = overlap / expectedWords.size;
  const score = Math.min(1, ratio * 1.2);

  let feedback: string;
  if (score >= 0.8) feedback = "Your answer covers the key concepts.";
  else if (score >= 0.5)
    feedback = "Your answer partially covers the expected concepts.";
  else if (score > 0)
    feedback =
      "Your answer touches on some relevant ideas but is missing key elements.";
  else feedback = "Your answer doesn't match the expected concepts.";

  return { score: Math.round(score * 100) / 100, feedback };
}

// ─── PHASE 18 — EXTENDED-TYPE GRADING ─────────────────────────────────────

/**
 * Phase 18 — route an extended-type answer (CODE / MATH / PROOF /
 * OPEN_RESPONSE_RUBRIC) to the matching grading service. Returns the
 * blended score, student-facing feedback, the per-criterion rubric
 * breakdown, and (for code) the sandbox artifacts the UI surfaces.
 *
 * Errors are caught — never let a sandbox flake fail the entire answer
 * path. On error we return a low score with a clear feedback message
 * so the student isn't blocked.
 */
async function gradeExtendedAnswer(args: {
  sessionQuestion: {
    id: string;
    questionText: string;
    correctAnswer: string;
    extendedType: string | null;
    sandboxConfig: unknown;
  };
  session: { courseId: string; topicName: string };
  studentId: string;
  answer: import("@/lib/types/sandbox").ExtendedAnswer;
}): Promise<{
  score: number;
  feedback: string;
  breakdown: import("@/lib/types/sandbox").RubricBreakdown | null;
  sandboxArtifacts: import("@/lib/types/session").AnswerFeedback["sandboxArtifacts"];
}> {
  try {
    const config = args.sessionQuestion.sandboxConfig as
      | import("@/lib/types/sandbox").SandboxConfig
      | null;
    if (!config) {
      throw new Error("sessionQuestion has extendedType but no sandboxConfig");
    }
    const rubric =
      config.kind === "open_response"
        ? config.criteria
        : [
            // Sensible default rubric per non-open type. Examiner-generated
            // questions land here when the upstream rubric was empty.
            {
              name: "Correctness",
              description: "The answer matches the deterministic signal where applicable.",
              maxScore: 6,
            },
            {
              name: "Approach",
              description: "The reasoning is clear and well-structured.",
              maxScore: 4,
            },
          ];

    const baseArgs = {
      parent: {
        kind: "session_question" as const,
        sessionQuestionId: args.sessionQuestion.id,
      },
      studentId: args.studentId,
      courseId: args.session.courseId,
      universityId: null,
      conceptId: null,
      conceptName: args.session.topicName,
      questionPrompt: args.sessionQuestion.questionText,
      rubric,
      baselineAnswer: args.sessionQuestion.correctAnswer,
    };

    if (args.answer.kind === "code" && config.kind === "code") {
      const { gradeCodeAnswer } = await import("./code-grading");
      const result = await gradeCodeAnswer({
        ...baseArgs,
        studentSource: args.answer.source,
        sandboxConfig: config,
      });
      const sandboxArtifacts = (result.grade.artifacts as { sandbox?: { stdout: string; stderr: string; testResults: import("@/lib/types/sandbox").TestResult[]; runtimeMs: number } } | null)?.sandbox;
      return {
        score: result.blendedScore,
        feedback: result.breakdown.feedback,
        breakdown: result.breakdown,
        sandboxArtifacts: sandboxArtifacts
          ? {
              stdout: sandboxArtifacts.stdout,
              stderr: sandboxArtifacts.stderr,
              testResults: sandboxArtifacts.testResults,
              runtimeMs: sandboxArtifacts.runtimeMs,
            }
          : null,
      };
    }

    if (args.answer.kind === "math" && config.kind === "math") {
      const { gradeMathAnswer } = await import("./math-grading");
      const result = await gradeMathAnswer({
        ...baseArgs,
        studentLatex: args.answer.latex,
        sandboxConfig: config,
      });
      return {
        score: result.blendedScore,
        feedback: result.breakdown.feedback,
        breakdown: result.breakdown,
        sandboxArtifacts: null,
      };
    }

    if (args.answer.kind === "proof" && config.kind === "proof") {
      const { gradeProofAnswer } = await import("./proof-grading");
      const result = await gradeProofAnswer({
        ...baseArgs,
        studentMarkdown: args.answer.markdown,
        sandboxConfig: config,
      });
      return {
        score: result.blendedScore,
        feedback: result.breakdown.feedback,
        breakdown: result.breakdown,
        sandboxArtifacts: null,
      };
    }

    if (args.answer.kind === "open" && config.kind === "open_response") {
      const { gradeOpenResponseRubric } = await import(
        "./open-response-grading"
      );
      const result = await gradeOpenResponseRubric({
        ...baseArgs,
        extendedType: "OPEN_RESPONSE_RUBRIC",
        studentAnswer: args.answer.text,
        sandboxResult: null,
        mathResult: null,
      });
      return {
        score: result.blendedScore,
        feedback: result.breakdown.feedback,
        breakdown: result.breakdown,
        sandboxArtifacts: null,
      };
    }

    throw new Error(
      `extendedType/answer.kind mismatch: type=${args.sessionQuestion.extendedType} answer=${args.answer.kind}`,
    );
  } catch (err) {
    logger.error("gradeExtendedAnswer failed", {
      err: err instanceof Error ? err.message : String(err),
      sessionQuestionId: args.sessionQuestion.id,
    });
    return {
      score: 0,
      feedback:
        "We couldn't grade this answer automatically. A human reviewer will follow up.",
      breakdown: null,
      sandboxArtifacts: null,
    };
  }
}

// ─── ANSWER QUESTION ──────────────────────────────────────────────────────

export async function answerQuestion(
  sessionId: string,
  studentId: string,
  questionId: string,
  answer: {
    selectedIndex?: number;
    text?: string;
    /// Phase 18 — discriminated extended-answer payload for CODE /
    /// MATH_DERIVATION / PROOF / OPEN_RESPONSE_RUBRIC questions.
    extendedAnswer?: import("@/lib/types/sandbox").ExtendedAnswer;
    confidence: number;
    timeMs: number;
  },
): Promise<AnswerFeedback> {
  const session = await db.studySession.findUniqueOrThrow({
    where: { id: sessionId },
  });
  if (session.studentId !== studentId) throw new Error("Unauthorized");

  const question = await db.sessionQuestion.findUniqueOrThrow({
    where: { id: questionId },
  });
  if (question.sessionId !== sessionId)
    throw new Error("Question not in this session");
  if (question.studentAnswer !== null) throw new Error("Already answered");

  // Grade
  let isCorrect = false;
  let score: number | null = null;
  let gradingFeedback: string | undefined;
  let processError: string | undefined;
  /// Phase 18 — captured here so the AnswerFeedback can include them.
  let rubricBreakdown: import("@/lib/types/sandbox").RubricBreakdown | null = null;
  let sandboxArtifacts: import("@/lib/types/session").AnswerFeedback["sandboxArtifacts"] = null;

  if (question.extendedType !== null && answer.extendedAnswer !== undefined) {
    // Phase 18 — extended-type grading branch. Routes to the matching
    // service which writes an OpenResponseGrade row keyed off this
    // SessionQuestion.id. Legacy MCQ/text path (below) is untouched.
    const extendedResult = await gradeExtendedAnswer({
      sessionQuestion: question,
      session,
      studentId,
      answer: answer.extendedAnswer,
    });
    score = extendedResult.score;
    isCorrect = score >= CORRECT_THRESHOLD;
    gradingFeedback = extendedResult.feedback;
    rubricBreakdown = extendedResult.breakdown;
    sandboxArtifacts = extendedResult.sandboxArtifacts;
  } else if (
    answer.selectedIndex !== undefined &&
    question.correctIndex !== null
  ) {
    isCorrect = answer.selectedIndex === question.correctIndex;
    score = isCorrect ? 1.0 : 0.0;
  } else if (answer.text !== undefined) {
    const gradeResult = await gradeSessionTextAnswer(
      question.questionText,
      question.correctAnswer,
      answer.text,
    );
    score = gradeResult.score;
    gradingFeedback = gradeResult.feedback;
    processError = gradeResult.processError;
    isCorrect = score >= CORRECT_THRESHOLD;
  }

  // Update question
  const studentAnswerForRow =
    answer.extendedAnswer !== undefined
      ? JSON.stringify(answer.extendedAnswer)
      : (answer.text ?? String(answer.selectedIndex ?? ""));
  await db.sessionQuestion.update({
    where: { id: questionId },
    data: {
      studentAnswer: studentAnswerForRow,
      selectedIndex: answer.selectedIndex ?? null,
      isCorrect,
      score,
      confidenceBefore: answer.confidence,
      timeToAnswerMs: answer.timeMs,
      answeredAt: new Date(),
    },
  });

  // Gamification pipeline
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
  } catch {
    /* non-critical */
  }

  // XP
  let xpEarned = 0;
  if (score !== null && score > 0) {
    const baseXp =
      question.phase === "WARMUP"
        ? XP_WARMUP_BONUS
        : question.phase === "BOSS_CHECK"
          ? XP_BOSS_PASS
          : XP_CORRECT_ANSWER;
    xpEarned = Math.round(baseXp * score);
    if (xpEarned > 0) {
      await awardXp(
        studentId,
        session.courseId,
        xpEarned,
        "Session answer",
        sessionId,
      );
    }
  }

  // ── Difficulty adaptation ──────────────────────────────────────────
  const newConsCorrect = isCorrect
    ? session.consecutiveCorrect + 1
    : 0;
  const newConsWrong = isCorrect ? 0 : session.consecutiveWrong + 1;
  const isHighConf = answer.confidence >= 4;
  const isLowConf = answer.confidence <= 2;

  let newDifficulty = session.currentDifficulty;
  if (isCorrect && newConsCorrect >= 2 && isHighConf) {
    if (newDifficulty === "EASY") newDifficulty = "MEDIUM";
    else if (newDifficulty === "MEDIUM") newDifficulty = "HARD";
  }
  if (!isCorrect && (newConsWrong >= 2 || isLowConf)) {
    if (newDifficulty === "HARD") newDifficulty = "MEDIUM";
    else if (newDifficulty === "MEDIUM") newDifficulty = "EASY";
  }

  // ── Determine next phase ──────────────────────────────────────────
  const { nextPhase, rescueContent } = await determineNextPhase(
    session,
    question,
    isCorrect,
    newConsCorrect,
    newConsWrong,
  );

  await db.studySession.update({
    where: { id: sessionId },
    data: {
      consecutiveCorrect:
        isCorrect && newConsCorrect >= 2 ? 0 : newConsCorrect,
      consecutiveWrong:
        !isCorrect && newConsWrong >= 2 ? 0 : newConsWrong,
      currentDifficulty: newDifficulty,
      currentPhase: nextPhase as unknown as PrismaPhase,
      repairCount:
        nextPhase === "RESCUE"
          ? session.repairCount + 1
          : session.repairCount,
    },
  });

  // Calibration feedback
  let calibrationFeedback: AnswerFeedback["calibrationFeedback"];
  if (isCorrect && answer.confidence <= 2) {
    calibrationFeedback = {
      label: "More confident than you think!",
      message: "You got it right — trust yourself more.",
    };
  } else if (!isCorrect && answer.confidence >= 4) {
    calibrationFeedback = {
      label: "Overconfident",
      message:
        "You felt sure, but this was wrong. We'll revisit it.",
    };
  }

  const allQs = await db.sessionQuestion.findMany({
    where: { sessionId },
  });
  const nextQuestion = await getNextUnanswered(sessionId);

  return {
    isCorrect,
    score: score ?? undefined,
    correctIndex: question.correctIndex ?? undefined,
    correctAnswer: question.correctAnswer,
    explanation: gradingFeedback ?? question.explanation ?? undefined,
    processError,
    nextPhase,
    rescueContent,
    xpEarned,
    calibrationFeedback,
    nextQuestion,
    progress: buildProgress(
      { currentPhase: nextPhase, consecutiveCorrect: newConsCorrect },
      allQs,
    ),
    rubricBreakdown,
    sandboxArtifacts,
  };
}

// ─── Phase transition logic ───────────────────────────────────────────────

async function determineNextPhase(
  session: {
    id: string;
    currentPhase: string;
    studentId: string;
    courseId: string;
    topicName: string;
    currentDifficulty: string;
    repairCount: number;
    masteryAttempts: number;
  },
  question: { phase: string },
  isCorrect: boolean,
  consCorrect: number,
  consWrong: number,
): Promise<{ nextPhase: SessionPhase; rescueContent?: RescueContent }> {
  const sessionId = session.id;

  // Check if there are still unanswered questions in current phase
  const phaseUnanswered = await db.sessionQuestion.count({
    where: {
      sessionId,
      phase: question.phase as never,
      studentAnswer: null,
    },
  });

  if (phaseUnanswered > 0) {
    // ── Rescue check mid-phase ─────────────────────────────────────
    if (consWrong >= RESCUE_TRIGGER && session.repairCount < RESCUE_MAX) {
      const rescue = await generateRescueContent(session);
      const existing = await db.sessionQuestion.count({
        where: { sessionId },
      });
      const rescueQs = await generateFallbackQuestions(
        session.topicName,
        2,
        "EASY",
      );
      if (rescueQs.length > 0) {
        await storeQuestions(
          sessionId,
          "RESCUE",
          normalizeQuestions(rescueQs).slice(0, 2),
          existing,
        );
      }
      return { nextPhase: "RESCUE", rescueContent: rescue };
    }
    return { nextPhase: session.currentPhase as SessionPhase };
  }

  // Phase-specific transitions
  switch (question.phase) {
    case "WARMUP": {
      // After warmup, move to teach
      return { nextPhase: "TEACH" };
    }

    case "GUIDED_PRACTICE": {
      // Check performance — if struggling, trigger rescue
      const gpCorrect = await db.sessionQuestion.count({
        where: {
          sessionId,
          phase: "GUIDED_PRACTICE",
          isCorrect: true,
        },
      });
      const gpTotal = await db.sessionQuestion.count({
        where: {
          sessionId,
          phase: "GUIDED_PRACTICE",
          studentAnswer: { not: null },
        },
      });

      if (gpTotal > 0 && gpCorrect / gpTotal < 0.5 && session.repairCount < RESCUE_MAX) {
        const rescue = await generateRescueContent(session);
        const existing = await db.sessionQuestion.count({
          where: { sessionId },
        });
        const rescueQs = await generateFallbackQuestions(
          session.topicName,
          2,
          "EASY",
        );
        if (rescueQs.length > 0) {
          await storeQuestions(
            sessionId,
            "RESCUE",
            normalizeQuestions(rescueQs).slice(0, 2),
            existing,
          );
        }
        return { nextPhase: "RESCUE", rescueContent: rescue };
      }

      // Generate mixed challenge questions (interleaved)
      await generateMixedChallengeQuestions(session);
      return { nextPhase: "MIXED_CHALLENGE" };
    }

    case "RESCUE": {
      const rescueCorrect = await db.sessionQuestion.count({
        where: { sessionId, phase: "RESCUE", isCorrect: true },
      });

      if (session.repairCount >= RESCUE_MAX) {
        // Max rescues — move forward
        await awardXp(
          session.studentId,
          session.courseId,
          XP_RESCUE_COMPLETE,
          "Rescue phase completed",
          sessionId,
        );
      }

      // Return to the phase we interrupted, or advance
      const previousPhase = session.currentPhase;
      if (
        previousPhase === "GUIDED_PRACTICE" ||
        previousPhase === "RESCUE"
      ) {
        await generateMixedChallengeQuestions(session);
        return { nextPhase: "MIXED_CHALLENGE" };
      }
      if (previousPhase === "MIXED_CHALLENGE") {
        await generateBossCheckQuestion(session);
        return { nextPhase: "BOSS_CHECK" };
      }
      // Default: move to mixed challenge
      await generateMixedChallengeQuestions(session);
      return { nextPhase: "MIXED_CHALLENGE" };
    }

    case "MIXED_CHALLENGE": {
      // Generate boss check question (transfer)
      await generateBossCheckQuestion(session);
      return { nextPhase: "BOSS_CHECK" };
    }

    case "BOSS_CHECK": {
      // Move to reflection
      return { nextPhase: "REFLECTION" };
    }

    // ── Legacy phase transitions (sessionVersion=1) ─────────────────
    case "LEARN_CHECK": {
      const allCorrect =
        (await db.sessionQuestion.count({
          where: { sessionId, phase: "LEARN_CHECK", isCorrect: false },
        })) === 0;
      if (allCorrect) {
        const existing = await db.sessionQuestion.count({
          where: { sessionId },
        });
        const qs = await generateQuestionsWithFallback(
          session.studentId,
          session.courseId,
          session.topicName,
          4,
          session.currentDifficulty as "EASY" | "MEDIUM" | "HARD",
        );
        if (qs.length > 0) await storeQuestions(sessionId, "PRACTICE", qs.slice(0, 4), existing);
        return { nextPhase: "PRACTICE" };
      }
      const existing = await db.sessionQuestion.count({
        where: { sessionId },
      });
      const qs = await generateFallbackQuestions(session.topicName, 2, "EASY");
      if (qs.length > 0)
        await storeQuestions(sessionId, "REPAIR", normalizeQuestions(qs).slice(0, 2), existing);
      return { nextPhase: "REPAIR" };
    }

    case "PRACTICE": {
      if (consWrong >= 2) {
        const existing = await db.sessionQuestion.count({
          where: { sessionId },
        });
        const qs = await generateFallbackQuestions(session.topicName, 2, "EASY");
        if (qs.length > 0)
          await storeQuestions(sessionId, "REPAIR", normalizeQuestions(qs).slice(0, 2), existing);
        return { nextPhase: "REPAIR" };
      }
      const existing = await db.sessionQuestion.count({
        where: { sessionId },
      });
      const qs = await generateFallbackQuestions(session.topicName, 3, "MEDIUM");
      const labeled = normalizeQuestions(qs)
        .slice(0, 3)
        .map((q, i) => ({
          ...q,
          difficulty: (["EASY", "MEDIUM", "HARD"] as const)[i] ?? "MEDIUM",
        }));
      if (labeled.length > 0)
        await storeQuestions(sessionId, "MASTERY_CHECK", labeled, existing);
      return { nextPhase: "MASTERY_CHECK" };
    }

    case "REPAIR": {
      if (session.repairCount >= RESCUE_MAX) {
        const existing = await db.sessionQuestion.count({
          where: { sessionId },
        });
        const qs = await generateFallbackQuestions(session.topicName, 3, "MEDIUM");
        if (qs.length > 0)
          await storeQuestions(sessionId, "MASTERY_CHECK", normalizeQuestions(qs).slice(0, 3), existing);
        return { nextPhase: "MASTERY_CHECK" };
      }
      const existing = await db.sessionQuestion.count({
        where: { sessionId },
      });
      const qs = await generateQuestionsWithFallback(
        session.studentId,
        session.courseId,
        session.topicName,
        4,
        lowerDifficulty(session.currentDifficulty),
      );
      if (qs.length > 0) await storeQuestions(sessionId, "PRACTICE", qs.slice(0, 4), existing);
      return { nextPhase: "PRACTICE" };
    }

    case "MASTERY_CHECK": {
      const mcQuestions = await db.sessionQuestion.findMany({
        where: { sessionId, phase: "MASTERY_CHECK" },
      });
      const mcCorrect = mcQuestions.filter(
        (q) => q.isCorrect === true,
      ).length;
      const hardQ = mcQuestions.find((q) => q.difficulty === "HARD");
      const passed =
        mcCorrect >= 2 && (hardQ?.isCorrect === true || !hardQ);

      if (passed) return { nextPhase: "COMPLETE" };

      if (session.masteryAttempts < 1) {
        await db.studySession.update({
          where: { id: sessionId },
          data: { masteryAttempts: session.masteryAttempts + 1 },
        });
        const existing = await db.sessionQuestion.count({
          where: { sessionId },
        });
        const qs = await generateFallbackQuestions(session.topicName, 2, "EASY");
        if (qs.length > 0)
          await storeQuestions(sessionId, "REPAIR", normalizeQuestions(qs).slice(0, 2), existing);
        return { nextPhase: "REPAIR" };
      }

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

// ─── Generate mixed challenge questions (interleaved) ─────────────────────

async function generateMixedChallengeQuestions(session: {
  id: string;
  studentId: string;
  courseId: string;
  topicName: string;
  currentDifficulty: string;
}) {
  const existing = await db.sessionQuestion.count({
    where: { sessionId: session.id },
  });

  // Primary topic questions
  const primaryQs = await generateQuestionsWithFallback(
    session.studentId,
    session.courseId,
    session.topicName,
    MIXED_CHALLENGE_PRIMARY,
    session.currentDifficulty as "EASY" | "MEDIUM" | "HARD",
  );

  const allQuestions: PracticeQuestion[] = [...normalizeQuestions(primaryQs).slice(0, MIXED_CHALLENGE_PRIMARY)];
  const topicNames: string[] = allQuestions.map(() => session.topicName);

  // Interleaved questions from adjacent concepts
  try {
    const candidates = await selectInterleavingCandidates(
      session.studentId,
      session.courseId,
      session.topicName,
      MIXED_CHALLENGE_INTERLEAVE,
    );

    for (const candidate of candidates.slice(0, MIXED_CHALLENGE_INTERLEAVE)) {
      const qs = await generateFallbackQuestions(
        candidate.conceptName,
        1,
        "MEDIUM",
      );
      const valid = normalizeQuestions(qs);
      if (valid.length > 0) {
        allQuestions.push(valid[0]);
        topicNames.push(candidate.conceptName);
      }
    }
  } catch {
    /* interleaving is optional — proceed without */
  }

  // Shuffle to mix primary and interleaved questions
  for (let i = allQuestions.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [allQuestions[i], allQuestions[j]] = [allQuestions[j], allQuestions[i]];
    [topicNames[i], topicNames[j]] = [topicNames[j], topicNames[i]];
  }

  if (allQuestions.length > 0) {
    await storeQuestions(
      session.id,
      "MIXED_CHALLENGE",
      allQuestions,
      existing,
      { sourceTopicNames: topicNames },
    );
  }
}

// ─── Generate boss check question (transfer) ─────────────────────────────

async function generateBossCheckQuestion(session: {
  id: string;
  studentId: string;
  courseId: string;
  topicName: string;
}) {
  const existing = await db.sessionQuestion.count({
    where: { sessionId: session.id },
  });

  const qs = await generateTransferQuestion(session.topicName, "HARD");
  const valid = normalizeQuestions(qs);
  if (valid.length > 0) {
    await storeQuestions(session.id, "BOSS_CHECK", valid.slice(0, 1), existing);
  }
}

// ─── SUBMIT REFLECTION ────────────────────────────────────────────────────

export async function submitReflection(
  sessionId: string,
  studentId: string,
  reflection: ReflectionData,
): Promise<SessionState> {
  const session = await db.studySession.findUniqueOrThrow({
    where: { id: sessionId },
  });
  if (session.studentId !== studentId) throw new Error("Unauthorized");

  // Evaluate teach-back for residual misconceptions (optional)
  let teachBackEvaluation: ReflectionData["teachBackEvaluation"];
  if (reflection.teachBack && reflection.teachBack.length > 20) {
    try {
      const ai = getAIProvider();
      const raw = await ai.generateText({
        messages: [
          {
            role: "system",
            content:
              'You evaluate student explanations for misconceptions. Return JSON: {"hasResidualMisconceptions": boolean, "feedback": "string"}',
          },
          {
            role: "user",
            content: `Topic: "${session.topicName}"\nStudent's explanation: "${reflection.teachBack}"\n\nDoes this explanation contain any misconceptions or significant gaps?`,
          },
        ],
        maxTokens: 150,
        temperature: 0.2,
        json: true,
      });

      if (raw) {
        const parsed = JSON.parse(raw);
        teachBackEvaluation = {
          hasResidualMisconceptions:
            parsed.hasResidualMisconceptions ?? false,
          feedback: parsed.feedback ?? "",
        };
      }
    } catch {
      /* non-critical */
    }
  }

  const reflectionWithEval: ReflectionData = {
    ...reflection,
    teachBackEvaluation,
  };

  await db.studySession.update({
    where: { id: sessionId },
    data: {
      reflectionData: reflectionWithEval as object,
      currentPhase: PrismaPhase.COMPLETE,
    },
  });

  // XP for reflection
  await awardXp(
    studentId,
    session.courseId,
    XP_REFLECTION,
    "Completed reflection",
    sessionId,
  );

  // If student wants to repeat, schedule an immediate follow-up mission
  if (reflection.nextAction === "repeat") {
    try {
      const plan = await db.studyPlan.findFirst({
        where: { studentId, courseId: session.courseId, status: "ACTIVE" },
      });
      if (plan) {
        await db.studyMission.create({
          data: {
            planId: plan.id,
            type: "PRACTICE_DRILL",
            topicName: session.topicName,
            title: `Practice: ${session.topicName}`,
            description: `You requested another practice session on this topic.`,
            status: "PENDING",
            priority: 1, // highest priority
          },
        });
      }
    } catch {
      /* non-critical */
    }
  }

  return buildSessionState(sessionId);
}

// ─── COMPLETE SESSION ─────────────────────────────────────────────────────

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

  const answered = session.questions.filter(
    (q) => q.studentAnswer !== null,
  );
  const correct = answered.filter((q) => q.isCorrect === true);
  const accuracy =
    answered.length > 0 ? correct.length / answered.length : 0;

  // Check boss check result (v2) or mastery check (v1)
  const bossQuestions = session.questions.filter(
    (q) =>
      q.phase === "BOSS_CHECK" && q.studentAnswer !== null,
  );
  const bossCheckPassed =
    bossQuestions.length > 0 &&
    bossQuestions.every((q) => q.isCorrect === true);

  const mcQuestions = session.questions.filter(
    (q) =>
      q.phase === "MASTERY_CHECK" && q.studentAnswer !== null,
  );
  const mcCorrect = mcQuestions.filter(
    (q) => q.isCorrect === true,
  ).length;
  const masteryCheckPassed =
    mcQuestions.length > 0 ? mcCorrect >= 2 : bossCheckPassed;

  // Calculate mastery change
  const masteryBefore = session.masteryBefore ?? 0;
  let masteryAfter = masteryBefore;
  if (masteryCheckPassed || bossCheckPassed) {
    masteryAfter = Math.min(
      100,
      Math.max(masteryBefore + 20, accuracy * 100),
    );
  } else {
    masteryAfter = Math.min(100, masteryBefore + accuracy * 10);
  }

  // Build phase breakdown
  const phaseGroups = new Map<
    string,
    { asked: number; correct: number }
  >();
  for (const q of answered) {
    const group = phaseGroups.get(q.phase) ?? {
      asked: 0,
      correct: 0,
    };
    group.asked++;
    if (q.isCorrect) group.correct++;
    phaseGroups.set(q.phase, group);
  }
  const phases = Array.from(phaseGroups.entries()).map(
    ([phase, data]) => ({
      phase,
      questionsAsked: data.asked,
      correctCount: data.correct,
    }),
  );

  // Collect topics covered
  const topicsCovered = [
    ...new Set([
      session.topicName,
      ...session.questions
        .map((q) => (q as Record<string, unknown>).sourceTopicName as string)
        .filter(Boolean),
    ]),
  ];

  // Warm-up concepts
  const warmupConcepts = session.questions
    .filter((q) => q.phase === "WARMUP")
    .map((q) => (q as Record<string, unknown>).sourceTopicName as string)
    .filter(Boolean);

  // Total XP
  let totalXp = 0;
  if (masteryCheckPassed || bossCheckPassed) {
    totalXp += XP_MASTERY_PASS;
    await awardXp(
      studentId,
      session.courseId,
      XP_MASTERY_PASS,
      "Session mastery passed",
      sessionId,
    );
  }

  const rescueTriggered = session.repairCount > 0;

  const result: SessionResult = {
    totalQuestions: answered.length,
    correctCount: correct.length,
    accuracy: Math.round(accuracy * 100),
    masteryBefore,
    masteryAfter: Math.round(masteryAfter),
    masteryDelta: Math.round(masteryAfter - masteryBefore),
    xpEarned: totalXp,
    rescueTriggered,
    topicsCovered,
    phases,
    warmupConcepts: warmupConcepts.length > 0 ? warmupConcepts : undefined,
    reflection: (session as Record<string, unknown>).reflectionData as ReflectionData | undefined,
  };

  // Update session
  await db.studySession.update({
    where: { id: sessionId },
    data: {
      status: "COMPLETED",
      currentPhase: PrismaPhase.COMPLETE,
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
        level:
          masteryAfter >= 85
            ? "MASTERED"
            : masteryAfter >= 60
              ? "PROFICIENT"
              : masteryAfter >= 40
                ? "DEVELOPING"
                : "BEGINNING",
        lastAssessedAt: new Date(),
        responseCount: { increment: answered.length },
      },
    });
  } catch {
    /* topic mastery row may not exist yet */
  }

  // Record streak
  try {
    await recordActivity(studentId, session.courseId);
  } catch {
    /* non-critical */
  }

  // Mark study plan stale
  try {
    await markStudyPlansStaleForStudent(
      studentId,
      session.courseId,
      "mastery_shifted",
      sessionId,
    );
  } catch {
    /* non-critical */
  }

  // Complete linked mission + FSRS-based review scheduling
  if (session.missionId) {
    try {
      const mission = await db.studyMission.findUnique({
        where: { id: session.missionId },
        select: { id: true, planId: true, type: true, priority: true },
      });

      if (mission) {
        const masteryDelta = masteryAfter - masteryBefore;

        if (masteryDelta >= 15) {
          await db.studyMission.update({
            where: { id: mission.id },
            data: { status: "COMPLETED", completedAt: new Date() },
          });
        } else if (masteryDelta < 5) {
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
              priority: Math.max(1, mission.priority - 1),
            },
          });
        } else {
          await db.studyMission.update({
            where: { id: mission.id },
            data: { status: "COMPLETED", completedAt: new Date() },
          });
        }

        await db.studyMissionItem.updateMany({
          where: {
            missionId: session.missionId,
            isCompleted: false,
          },
          data: { isCompleted: true, completedAt: new Date() },
        });

        // ── FSRS-based spaced repetition scheduling ──────────────────
        // Use the concept's stability to compute the optimal review interval
        // instead of hardcoded 1/3/7/14 day intervals.
        let reviewIntervalDays: number;
        try {
          const conceptMastery = await db.conceptMastery.findFirst({
            where: {
              studentId,
              concept: {
                courseId: session.courseId,
                name: session.topicName,
              },
            },
            select: { history: true },
          });
          const history =
            (conceptMastery?.history as MasterySnapshot[] | null) ??
            [];
          const lastStability =
            history[history.length - 1]?.stability ?? 24;
          reviewIntervalDays = computeOptimalInterval(
            lastStability,
            0.85,
          );
        } catch {
          // Fallback to mastery-based intervals
          reviewIntervalDays =
            masteryAfter >= 85
              ? 14
              : masteryAfter >= 60
                ? 7
                : masteryAfter >= 40
                  ? 3
                  : 1;
        }

        const scheduledAt = new Date(
          Date.now() + reviewIntervalDays * 24 * 60 * 60 * 1000,
        );

        try {
          await db.studyMission.create({
            data: {
              planId: mission.planId,
              type: "REVIEW",
              topicName: session.topicName,
              title: `Review: ${session.topicName}`,
              description: `Memory refresh scheduled in ${Math.round(reviewIntervalDays)} day${reviewIntervalDays === 1 ? "" : "s"}. Based on your retention pattern.`,
              status: "PENDING",
              priority: 90,
              scheduledAt,
            },
          });
        } catch {
          /* non-critical — duplicate or plan archived */
        }

        // Re-rank pending missions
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
            const ageDays =
              (Date.now() - m.createdAt.getTime()) /
              (1000 * 60 * 60 * 24);
            if (ageDays > 3 && m.priority > 5) {
              await db.studyMission.update({
                where: { id: m.id },
                data: {
                  priority: Math.max(
                    1,
                    m.priority - Math.floor(ageDays / 3),
                  ),
                },
              });
            }
          }
        } catch {
          /* non-critical */
        }
      }
    } catch {
      /* mission may already be completed */
    }
  }

  await logEvent({
    type: "SESSION_COMPLETED",
    userId: studentId,
    courseId: session.courseId,
    payload: {
      sessionId,
      topicName: session.topicName,
      passed: masteryCheckPassed || bossCheckPassed,
      accuracy: result.accuracy,
      masteryDelta: result.masteryDelta,
      topicsCovered,
      sessionVersion: 2,
    },
  });

  return result;
}

// ─── GET EXPLANATION ──────────────────────────────────────────────────────

export async function getExplanation(
  sessionId: string,
  studentId: string,
  type: "simpler" | "from_notes",
): Promise<ExplainResponse> {
  const session = await db.studySession.findUniqueOrThrow({
    where: { id: sessionId },
  });
  if (session.studentId !== studentId) throw new Error("Unauthorized");

  const learnContent = session.learnContent as LearnContent | null;

  if (type === "from_notes") {
    return {
      explanation:
        learnContent?.sourceGrounding ??
        "No specific course material notes available for this topic.",
      materialAnchors: learnContent?.materialAnchors ?? [],
    };
  }

  const ai = getAIProvider();
  try {
    const raw = await ai.generateText({
      messages: [
        {
          role: "system",
          content:
            "You explain things simply, like talking to a friend. No jargon. Short sentences.",
        },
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

// ─── ABANDON SESSION ──────────────────────────────────────────────────────

export async function abandonSession(
  sessionId: string,
  studentId: string,
): Promise<void> {
  const session = await db.studySession.findUniqueOrThrow({
    where: { id: sessionId },
  });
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
    payload: {
      sessionId,
      topicName: session.topicName,
      phase: session.currentPhase,
    },
  });
}

// ─── GET SESSION STATE (for resume) ───────────────────────────────────────

export { buildSessionState };
