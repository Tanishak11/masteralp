import { db } from "@/lib/db";

// ── Signal classification ──────────────────────────────────────────────────
//
// Mirrors the inline logic in
// src/app/professor/courses/[courseId]/assessments/[assessmentId]/submissions/page.tsx
// so aggregate numbers stay identical whether the page reads responses
// directly or goes through this helper.

export type Signal = "mastery" | "unstable" | "misconception" | "knowledgeGap";

export function classifySignal(
  isCorrect: boolean | null,
  confidence: string | null
): Signal {
  const isHigh = confidence === "HIGH" || confidence === "VERY_HIGH";
  const correct = isCorrect === true;
  if (correct && isHigh) return "mastery";
  if (correct && !isHigh) return "unstable";
  if (!correct && isHigh) return "misconception";
  return "knowledgeGap";
}

export interface QuestionStat {
  questionId: string;
  prompt: string;
  answerKey: unknown;
  points: number;
  correct: number;
  total: number;
  accuracy: number; // 0..100
  misconceptions: number;
  /// Top wrong free-form answers (truncated, de-duped), for the LLM.
  commonWrongAnswers: string[];
  /// Most common misconception error-types flagged on this question.
  topErrorTypes: Array<{ errorType: string; count: number }>;
  /// Concept names linked to this question (from QuestionConcept joins).
  concepts: string[];
  /// Topic names linked to this question (from QuestionTopic joins).
  topics: string[];
}

export interface ClassResultAggregate {
  attemptCount: number;
  avgScore: number | null;
  totalResponses: number;
  signals: Record<Signal, number>;
  signalPct: Record<Signal, number>; // 0..100
  /// Questions sorted hardest-first (lowest accuracy first).
  questionStats: QuestionStat[];
  /// Concept names most implicated in wrong answers, sorted by count desc.
  weakConcepts: Array<{ concept: string; wrongCount: number }>;
  /// Topic names most implicated in wrong answers, sorted by count desc.
  weakTopics: Array<{ topic: string; wrongCount: number }>;
  /// Class-wide top misconception error types.
  topErrorTypes: Array<{ errorType: string; count: number }>;
}

function truncate(s: string, max = 80): string {
  if (s.length <= max) return s;
  return s.slice(0, max - 1) + "\u2026";
}

function stringifyAnswer(answer: unknown): string | null {
  if (answer == null) return null;
  if (typeof answer === "string") return answer.trim() || null;
  try {
    return JSON.stringify(answer);
  } catch {
    return null;
  }
}

/// Aggregates everything the submissions page + class-review generator
/// needs in a single query. Safe to call even when there are zero graded
/// attempts — returns an empty shell rather than throwing.
export async function aggregateAssessmentResults(
  assessmentId: string
): Promise<ClassResultAggregate> {
  const attempts = await db.assessmentAttempt.findMany({
    where: { assessmentId, status: "GRADED" },
    select: {
      id: true,
      percentage: true,
      responses: {
        select: {
          answer: true,
          confidence: true,
          isCorrect: true,
          errorType: true,
          awardedPoints: true,
          question: {
            select: {
              id: true,
              prompt: true,
              points: true,
              answerKey: true,
              concepts: { select: { concept: { select: { name: true } } } },
              topics: { select: { topic: { select: { name: true } } } },
            },
          },
        },
      },
    },
  });

  const attemptCount = attempts.length;
  const avgScore =
    attemptCount > 0
      ? Math.round(
          attempts.reduce((s, a) => s + (a.percentage ?? 0), 0) / attemptCount
        )
      : null;

  const allResponses = attempts.flatMap((a) => a.responses);
  const signals: Record<Signal, number> = {
    mastery: 0,
    unstable: 0,
    misconception: 0,
    knowledgeGap: 0,
  };
  for (const r of allResponses) {
    signals[classifySignal(r.isCorrect, r.confidence)]++;
  }
  const totalSignals = Object.values(signals).reduce((s, n) => s + n, 0);
  const signalPct: Record<Signal, number> =
    totalSignals > 0
      ? {
          mastery: Math.round((signals.mastery / totalSignals) * 100),
          unstable: Math.round((signals.unstable / totalSignals) * 100),
          misconception: Math.round(
            (signals.misconception / totalSignals) * 100
          ),
          knowledgeGap: Math.round(
            (signals.knowledgeGap / totalSignals) * 100
          ),
        }
      : { mastery: 0, unstable: 0, misconception: 0, knowledgeGap: 0 };

  // Per-question aggregation, keyed by questionId (stable across prompts).
  const byQuestion = new Map<
    string,
    {
      questionId: string;
      prompt: string;
      answerKey: unknown;
      points: number;
      correct: number;
      total: number;
      misconceptions: number;
      wrongAnswers: Map<string, number>;
      errorTypes: Map<string, number>;
      concepts: Set<string>;
      topics: Set<string>;
    }
  >();

  // Class-wide concept / topic / error-type tallies for wrong answers.
  const conceptWrong = new Map<string, number>();
  const topicWrong = new Map<string, number>();
  const errorTypeTotals = new Map<string, number>();

  for (const r of allResponses) {
    const q = r.question;
    if (!byQuestion.has(q.id)) {
      byQuestion.set(q.id, {
        questionId: q.id,
        prompt: q.prompt,
        answerKey: q.answerKey,
        points: q.points,
        correct: 0,
        total: 0,
        misconceptions: 0,
        wrongAnswers: new Map(),
        errorTypes: new Map(),
        concepts: new Set(q.concepts.map((c) => c.concept.name)),
        topics: new Set(q.topics.map((t) => t.topic.name)),
      });
    }
    const stat = byQuestion.get(q.id)!;
    stat.total++;
    if (r.isCorrect) {
      stat.correct++;
    } else {
      const ans = stringifyAnswer(r.answer);
      if (ans) {
        const key = truncate(ans, 120);
        stat.wrongAnswers.set(key, (stat.wrongAnswers.get(key) ?? 0) + 1);
      }
      for (const c of q.concepts)
        conceptWrong.set(
          c.concept.name,
          (conceptWrong.get(c.concept.name) ?? 0) + 1
        );
      for (const t of q.topics)
        topicWrong.set(t.topic.name, (topicWrong.get(t.topic.name) ?? 0) + 1);
    }
    if (classifySignal(r.isCorrect, r.confidence) === "misconception") {
      stat.misconceptions++;
    }
    if (r.errorType) {
      stat.errorTypes.set(
        r.errorType,
        (stat.errorTypes.get(r.errorType) ?? 0) + 1
      );
      errorTypeTotals.set(
        r.errorType,
        (errorTypeTotals.get(r.errorType) ?? 0) + 1
      );
    }
  }

  const questionStats: QuestionStat[] = [...byQuestion.values()]
    .map((s) => ({
      questionId: s.questionId,
      prompt: s.prompt,
      answerKey: s.answerKey,
      points: s.points,
      correct: s.correct,
      total: s.total,
      accuracy: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
      misconceptions: s.misconceptions,
      commonWrongAnswers: [...s.wrongAnswers.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([k]) => k),
      topErrorTypes: [...s.errorTypes.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([errorType, count]) => ({ errorType, count })),
      concepts: [...s.concepts],
      topics: [...s.topics],
    }))
    // Hardest first (accuracy asc, then misconceptions desc as tiebreaker).
    .sort((a, b) =>
      a.accuracy !== b.accuracy
        ? a.accuracy - b.accuracy
        : b.misconceptions - a.misconceptions
    );

  const weakConcepts = [...conceptWrong.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([concept, wrongCount]) => ({ concept, wrongCount }));

  const weakTopics = [...topicWrong.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([topic, wrongCount]) => ({ topic, wrongCount }));

  const topErrorTypes = [...errorTypeTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([errorType, count]) => ({ errorType, count }));

  return {
    attemptCount,
    avgScore,
    totalResponses: allResponses.length,
    signals,
    signalPct,
    questionStats,
    weakConcepts,
    weakTopics,
    topErrorTypes,
  };
}
