import { db } from "@/lib/db";
import type { AnswerKeyEntry } from "@/lib/services/question-hygiene";

// ───────────────────────────────────────────────────────────────────────────
//  practice-session.ts
//
//  Server-side answer-key store for student practice tests.
//
//  The OLD flow was:
//    1. /api/study-plans/practice-test generates N questions
//    2. Response includes correctIndex / correctAnswer / explanation for
//       every question
//    3. Frontend keeps those fields in React state
//    4. Any student with DevTools can read the JSON payload + React state
//       before clicking a single option
//
//  The NEW flow is:
//    1. Generation runs, the questions are split into a PUBLIC view
//       (prompt, options, topic, difficulty) and a PRIVATE answer key
//       (correctIndex, correctAnswer, explanation)
//    2. A `PracticeSession` row is created with a random id; the private
//       key is stored on it as JSON
//    3. The public questions are sent to the client with a sessionId
//    4. When the student submits a response, they POST
//       { sessionId, questionIndex, answer, confidence } and the server
//       scores it against the stored key, then returns the verdict +
//       explanation
//
//  Implementation note: rather than add a new Prisma model + migration
//  just for this, we piggyback on the existing `GeneratedContent` table
//  (Json payload, userId FK). The `type` column distinguishes it from
//  professor-generated content. The payload stores both the public
//  questions and the private answer key under a single row, which the
//  grading endpoint reads by sessionId.
// ───────────────────────────────────────────────────────────────────────────

const SESSION_TYPE = "student_practice_session";

export interface StoredPracticeQuestion {
  id: number;
  type: string;
  prompt: string;
  options?: string[];
  topic: string;
  difficulty: string;
  sourceReference?: string;
}

export interface PracticeSessionPayload {
  title: string;
  difficulty: string;
  questions: StoredPracticeQuestion[];
  materialSourceCount: number;
  materialTitles: string[];
  topicsCovered: string[];
  courseId: string;
}

interface PersistedSession {
  public: PracticeSessionPayload;
  key: AnswerKeyEntry[];
  createdAt: string;
}

/**
 * Create a new practice session. Stores the public payload + private
 * answer key on a GeneratedContent row and returns the row id, which
 * the client uses as the opaque session id for subsequent grading.
 */
export async function createPracticeSession(
  userId: string,
  payload: PracticeSessionPayload,
  answerKey: AnswerKeyEntry[]
): Promise<{ sessionId: string }> {
  const persisted: PersistedSession = {
    public: payload,
    key: answerKey,
    createdAt: new Date().toISOString(),
  };
  const row = await db.generatedContent.create({
    data: {
      userId,
      type: SESSION_TYPE,
      title: payload.title,
      content: persisted as unknown as object,
      confidenceLevel: "MEDIUM",
    },
    select: { id: true },
  });
  return { sessionId: row.id };
}

/**
 * Look up a practice session by id. Returns null when the session
 * doesn't exist, belongs to a different user, or is not a practice
 * session type. The caller should treat all three as "bad session".
 */
export async function getPracticeSession(
  sessionId: string,
  userId: string
): Promise<PersistedSession | null> {
  const row = await db.generatedContent.findUnique({
    where: { id: sessionId },
    select: { userId: true, type: true, content: true },
  });
  if (!row) return null;
  if (row.userId !== userId) return null;
  if (row.type !== SESSION_TYPE) return null;
  const payload = row.content as unknown as PersistedSession | null;
  if (!payload || !payload.public || !Array.isArray(payload.key)) return null;
  return payload;
}

/**
 * Grade a single answer against the stored key. Never returns the full
 * key — only the verdict for the question the student just submitted.
 * This is the call the student-facing practice test component invokes
 * after the student clicks an option, so they get immediate feedback
 * without ever having the full answer sheet in their browser.
 */
export interface GradeResponse {
  isCorrect: boolean;
  correctIndex?: number;
  correctAnswer?: string;
  explanation?: string;
}

export async function gradePracticeAnswer(
  sessionId: string,
  userId: string,
  questionIndex: number,
  submitted: { selectedIndex?: number; text?: string }
): Promise<{ ok: true; result: GradeResponse } | { ok: false; error: string }> {
  const session = await getPracticeSession(sessionId, userId);
  if (!session) return { ok: false, error: "Session not found" };
  if (questionIndex < 0 || questionIndex >= session.public.questions.length) {
    return { ok: false, error: "Invalid question index" };
  }

  const key = session.key[questionIndex] ?? {};

  let isCorrect = false;
  let gradingFeedback: string | undefined;

  if (typeof key.correctIndex === "number" && typeof submitted.selectedIndex === "number") {
    isCorrect = submitted.selectedIndex === key.correctIndex;
  } else if (key.correctAnswer && submitted.text) {
    // AI-powered grading for text answers — supports synonyms, rephrasings,
    // and partial credit instead of requiring exact string matches.
    const questionPrompt = session.public.questions[questionIndex]?.prompt ?? "";
    const { gradeTextAnswer } = await import("@/lib/services/text-grading");
    const grade = await gradeTextAnswer(questionPrompt, key.correctAnswer, submitted.text);
    isCorrect = grade.score >= 0.6;
    gradingFeedback = grade.feedback;
  }

  return {
    ok: true,
    result: {
      isCorrect,
      correctIndex: key.correctIndex,
      correctAnswer: key.correctAnswer,
      explanation: gradingFeedback
        ? `${gradingFeedback}${key.explanation ? `\n\n${key.explanation}` : ""}`
        : key.explanation,
    },
  };
}

/**
 * Return the full answer key for a session. Used by the "Review answers"
 * phase at the end of a test, after the student has submitted every
 * question. Refuses to return if the caller is not the session owner.
 */
export async function revealPracticeAnswers(
  sessionId: string,
  userId: string
): Promise<{ questions: StoredPracticeQuestion[]; key: AnswerKeyEntry[] } | null> {
  const session = await getPracticeSession(sessionId, userId);
  if (!session) return null;
  return { questions: session.public.questions, key: session.key };
}

// ── Quality validation (strips garbage questions BEFORE session is saved) ──

/**
 * Drop questions that the LLM returned without enough information to grade
 * or display. This is what fixes the "second question had no answers" bug:
 * if the LLM produces an MC question with missing correctIndex, we either
 * repair it (single obvious candidate) or reject it entirely rather than
 * letting it reach the student.
 */
export function validatePracticeQuestions<
  Q extends {
    type?: string;
    prompt?: string;
    options?: string[];
    correctIndex?: number;
    correctAnswer?: string;
    explanation?: string;
  },
>(
  questions: Q[]
): { accepted: Q[]; rejected: Array<{ q: Q; reason: string }> } {
  const accepted: Q[] = [];
  const rejected: Array<{ q: Q; reason: string }> = [];
  const seenPrompts = new Set<string>();

  for (const q of questions) {
    const prompt = (q.prompt ?? "").trim();
    if (prompt.length < 15) {
      rejected.push({ q, reason: "prompt too short" });
      continue;
    }
    const promptKey = prompt.toLowerCase().replace(/\s+/g, " ").slice(0, 160);
    if (seenPrompts.has(promptKey)) {
      rejected.push({ q, reason: "duplicate prompt" });
      continue;
    }
    seenPrompts.add(promptKey);

    const type = q.type ?? "";
    if (type === "MULTIPLE_CHOICE" || type === "TRUE_FALSE") {
      if (!Array.isArray(q.options) || q.options.length < 2) {
        rejected.push({ q, reason: "MC/TF missing options" });
        continue;
      }
      // Reject if all options are identical (broken gen) or any option is
      // a placeholder string.
      const dedup = new Set(q.options.map((o) => o.trim().toLowerCase()));
      if (dedup.size !== q.options.length) {
        rejected.push({ q, reason: "MC options have duplicates" });
        continue;
      }
      if (q.options.some((o) => !o || !o.trim())) {
        rejected.push({ q, reason: "MC has blank options" });
        continue;
      }
      if (
        typeof q.correctIndex !== "number" ||
        q.correctIndex < 0 ||
        q.correctIndex >= q.options.length
      ) {
        rejected.push({ q, reason: "MC/TF has missing or out-of-range correctIndex" });
        continue;
      }
    } else if (type === "SHORT_ANSWER" || type === "CONCEPT_CHECK") {
      if (!q.correctAnswer || q.correctAnswer.trim().length < 2) {
        rejected.push({ q, reason: "SHORT_ANSWER has empty correctAnswer" });
        continue;
      }
    } else {
      rejected.push({ q, reason: `unknown type "${type}"` });
      continue;
    }

    accepted.push(q);
  }

  return { accepted, rejected };
}
