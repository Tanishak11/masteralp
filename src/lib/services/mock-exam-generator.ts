/**
 * Mock Exam Paper generator — Phase 20 (Pillar 6) P20/3.
 *
 * Generates a `MockExamPaper` for a per-(student, exam) runway. Picks
 * the top N weakest *linked* concepts from the exam's coverage and
 * generates questions in parallel via the shared
 * `generateQuestionsWithFallback` pipeline (same generator the V3
 * session anchor block uses).
 *
 * Idempotent: if an UNCOMPLETED paper already exists for this
 * (student, exam), returns it without regenerating. The caller can
 * force a fresh paper by deleting the row first — but the typical
 * student tap on "Generate" should never burn LLM calls twice.
 *
 * Plan §4.6 calls for "Examiner with stricter prompt + Critic at
 * higher rigor" — that's a prompt-tightening follow-up. For the MVP
 * we ship with the same generator the V3 session uses, since it's
 * already Critic-verified for individual questions. The "stricter
 * exam tone" prompt diff lands with P20/3b or 3c.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  generateFallbackQuestions,
  normalizeQuestions,
} from "@/lib/services/session-engine";
import { generateTopicPractice } from "@/lib/services/study-plan";
import type { PracticeQuestion } from "@/lib/types/study-plan";

// ─── Tunables ────────────────────────────────────────────────────

/** How many distinct concepts the mock exam targets. */
const TARGET_CONCEPTS = 4;
/** Questions generated per targeted concept. Total ≈ TARGET × PER. */
const QUESTIONS_PER_CONCEPT = 2;
/** Time limit in minutes — heuristic for MVP. */
const TIME_LIMIT_MINUTES = 60;
/** Per-question difficulty hint for the generator. */
const EXAM_DIFFICULTY: "EASY" | "MEDIUM" | "HARD" = "MEDIUM";

/**
 * Exam-tone prompt nudge — Phase 20 (Pillar 6) P20/3d.
 *
 * Threaded through `generateTopicPractice`'s `errorTargetingContext`
 * channel because that's the existing dynamic-instruction slot the
 * generator already concatenates onto the user message. Cheap +
 * contained — no edits to the shared generator prompt template.
 *
 * Three deliberate diffs from the practice tone:
 *   1. Higher cognitive level — application / synthesis, not recall.
 *   2. No source-meta preamble ("as the case study notes…") — the
 *      student is supposed to *know* the material on an exam, not
 *      look it up.
 *   3. Distractors must be plausible misconceptions, not absurd —
 *      this is the single biggest quality gap on cheap LLM MCQs.
 */
const EXAM_TONE_INSTRUCTIONS =
  "EXAM MODE — these questions are for a graded mock exam, not a practice session. Generate at *exam* cognitive level: prioritize APPLICATION and SYNTHESIS questions (apply a concept to a novel scenario, choose between competing trade-offs, identify the principle behind a worked example) over rote-recall questions ('what is X', 'which of these is Y'). Avoid source-meta preambles such as 'as the case study notes', 'according to the materials', 'the textbook says' — the student is being tested, not asked to look things up. Distractors MUST be plausible common misconceptions a student who *partially* understood the topic would pick — not absurdly wrong options that are obviously eliminable.";

// ─── Public types ────────────────────────────────────────────────

export type MockExamGenerateResult =
  | {
      ok: true;
      paperId: string;
      questionCount: number;
      timeLimitMinutes: number;
      /** True when an existing paper was returned (no LLM calls made). */
      reused: boolean;
    }
  | {
      ok: false;
      reason:
        | "not_found"
        | "not_enrolled"
        | "expired"
        | "no_concepts"
        | "generation_failed";
    };

// ─── Public entry point ─────────────────────────────────────────

export async function generateMockExamPaper(
  studentId: string,
  examKeyDateId: string,
): Promise<MockExamGenerateResult> {
  const exam = await db.syllabusKeyDate
    .findUnique({
      where: { id: examKeyDateId },
      select: {
        id: true,
        date: true,
        syllabus: { select: { courseId: true } },
      },
    })
    .catch(() => null);

  if (!exam) return { ok: false, reason: "not_found" };

  const enrollment = await db.enrollment
    .findUnique({
      where: {
        courseId_studentId: { courseId: exam.syllabus.courseId, studentId },
      },
      select: { courseId: true },
    })
    .catch(() => null);
  if (!enrollment) return { ok: false, reason: "not_enrolled" };

  if (exam.date.getTime() < Date.now()) {
    return { ok: false, reason: "expired" };
  }

  // Idempotency: an uncompleted paper for the same exam already exists,
  // surface it instead of burning more LLM calls. The exam-mode UI
  // (P20/3b) reuses the same paperId.
  const existing = await db.mockExamPaper
    .findFirst({
      where: { studentId, examKeyDateId, completedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, questions: true, timeLimit: true },
    })
    .catch(() => null);

  if (existing) {
    const existingCount = Array.isArray(existing.questions)
      ? existing.questions.length
      : 0;
    return {
      ok: true,
      paperId: existing.id,
      questionCount: existingCount,
      timeLimitMinutes: existing.timeLimit,
      reused: true,
    };
  }

  // Pull the exam's linked concepts + the student's mastery overlay so
  // we can prioritize the weakest nodes.
  const conceptRows = await db.syllabusKeyDateConcept
    .findMany({
      where: { keyDateId: exam.id, conceptId: { not: null } },
      select: {
        conceptId: true,
        concept: { select: { id: true, name: true } },
      },
    })
    .catch(() => []);

  const linkedConcepts = conceptRows
    .map((r) =>
      r.concept ? { conceptId: r.concept.id, name: r.concept.name } : null,
    )
    .filter((c): c is { conceptId: string; name: string } => c !== null);

  if (linkedConcepts.length === 0) {
    return { ok: false, reason: "no_concepts" };
  }

  const conceptIds = linkedConcepts.map((c) => c.conceptId);
  const masteryRows = await db.conceptMastery
    .findMany({
      where: {
        studentId,
        courseId: exam.syllabus.courseId,
        conceptId: { in: conceptIds },
      },
      select: { conceptId: true, score: true },
    })
    .catch(() => []);

  const scoreByConcept = new Map(
    masteryRows.map((m) => [m.conceptId, m.score]),
  );
  const ranked = [...linkedConcepts].sort((a, b) => {
    const sa = scoreByConcept.get(a.conceptId) ?? 0;
    const sb = scoreByConcept.get(b.conceptId) ?? 0;
    if (sa !== sb) return sa - sb;
    return a.name.localeCompare(b.name);
  });

  const targets = ranked.slice(0, TARGET_CONCEPTS);
  // If fewer linked concepts exist than TARGET_CONCEPTS, distribute the
  // intended total over the few we have so the paper still has some
  // breadth. e.g. 2 concepts × 4 each = 8 questions, not 4.
  const perConcept = Math.max(
    QUESTIONS_PER_CONCEPT,
    Math.ceil((TARGET_CONCEPTS * QUESTIONS_PER_CONCEPT) / targets.length),
  );

  // Parallel generation — each concept gets its own LLM call, all fired
  // together. With ~12s per call, 4 concepts → ~12-15s total.
  //
  // We deliberately skip `generateQuestionsWithFallback` (the V3 session
  // generator) because its pre-flight pulls the student's dominant
  // error patterns and biases toward those — the *opposite* of what a
  // mock exam wants. Mocks should test concepts uniformly; the runway
  // already picks the *concepts* by weakness, no need to double-bias.
  let groups: PracticeQuestion[][];
  try {
    groups = await Promise.all(
      targets.map((c) => generateExamQuestions(studentId, exam.syllabus.courseId, c.name, perConcept)),
    );
  } catch (err) {
    logger.error("mock-exam-generator: parallel generation threw", {
      studentId,
      examKeyDateId,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, reason: "generation_failed" };
  }

  // Interleave the per-concept question sets so the paper isn't grouped
  // by topic — feels more like a real exam where topics jump around.
  const interleaved: PracticeQuestion[] = [];
  const maxLen = Math.max(...groups.map((g) => g.length));
  for (let i = 0; i < maxLen; i++) {
    for (const g of groups) {
      if (g[i]) interleaved.push(g[i]);
    }
  }

  if (interleaved.length === 0) {
    return { ok: false, reason: "generation_failed" };
  }

  const paper = await db.mockExamPaper.create({
    data: {
      studentId,
      examKeyDateId,
      questions: interleaved as unknown as object,
      timeLimit: TIME_LIMIT_MINUTES,
    },
    select: { id: true, timeLimit: true },
  });

  // Stamp the runway row with the paperId so future detail reads see
  // the linkage without a join. Best-effort — the detail builder also
  // queries `MockExamPaper` directly.
  await db.examRunway
    .updateMany({
      where: { studentId, examKeyDateId },
      data: { mockExamPaperId: paper.id },
    })
    .catch((err) => {
      logger.warn("mock-exam-generator: runway link update failed", {
        paperId: paper.id,
        error: err instanceof Error ? err.message : String(err),
      });
    });

  return {
    ok: true,
    paperId: paper.id,
    questionCount: interleaved.length,
    timeLimitMinutes: paper.timeLimit,
    reused: false,
  };
}

/**
 * Per-concept exam-question generation. Calls the topic-practice
 * generator directly with the exam-tone instructions injected into
 * the `errorTargetingContext` slot, then falls back to the heuristic
 * fallback bank if the LLM call fails entirely.
 */
async function generateExamQuestions(
  studentId: string,
  courseId: string,
  conceptName: string,
  count: number,
): Promise<PracticeQuestion[]> {
  try {
    const raw = await generateTopicPractice(
      studentId,
      courseId,
      conceptName,
      count,
      EXAM_DIFFICULTY,
      EXAM_TONE_INSTRUCTIONS,
    );
    const valid = normalizeQuestions(raw);
    if (valid.length > 0) return valid;
  } catch (err) {
    logger.warn("mock-exam-generator: topic-practice call threw", {
      conceptName,
      error: err instanceof Error ? err.message : String(err),
    });
  }
  // Fallback path — the bank-built questions don't have exam tone, but
  // they at least keep the paper from coming back empty.
  try {
    const fb = await generateFallbackQuestions(
      conceptName,
      count,
      EXAM_DIFFICULTY,
      { withHints: false },
    );
    return normalizeQuestions(fb);
  } catch (err) {
    logger.warn("mock-exam-generator: fallback also failed", {
      conceptName,
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}
