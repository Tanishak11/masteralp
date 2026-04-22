import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";

vi.mock("@/lib/db", () => ({
  db: {
    assessmentAttempt: {
      findMany: vi.fn(),
    },
  },
}));

let aggregateAssessmentResults: typeof import("@/lib/services/class-review-aggregator").aggregateAssessmentResults;
let classifySignal: typeof import("@/lib/services/class-review-aggregator").classifySignal;

beforeAll(async () => {
  const mod = await import("@/lib/services/class-review-aggregator");
  aggregateAssessmentResults = mod.aggregateAssessmentResults;
  classifySignal = mod.classifySignal;
});

// Build an attempt response with defaults — keeps each test readable.
function resp(partial: Partial<{
  isCorrect: boolean | null;
  confidence: string | null;
  answer: unknown;
  errorType: string | null;
  questionId: string;
  prompt: string;
  points: number;
  answerKey: unknown;
  concepts: string[];
  topics: string[];
}>): unknown {
  return {
    answer: partial.answer ?? null,
    confidence: partial.confidence ?? null,
    isCorrect: partial.isCorrect ?? null,
    errorType: partial.errorType ?? null,
    awardedPoints: null,
    question: {
      id: partial.questionId ?? "q-1",
      prompt: partial.prompt ?? "What is 2+2?",
      points: partial.points ?? 1,
      answerKey: partial.answerKey ?? "4",
      concepts: (partial.concepts ?? []).map((name) => ({ concept: { name } })),
      topics: (partial.topics ?? []).map((name) => ({ topic: { name } })),
    },
  };
}

describe("classifySignal", () => {
  it("returns mastery when correct + HIGH / VERY_HIGH confidence", () => {
    expect(classifySignal(true, "HIGH")).toBe("mastery");
    expect(classifySignal(true, "VERY_HIGH")).toBe("mastery");
  });
  it("returns unstable when correct but not HIGH", () => {
    expect(classifySignal(true, "LOW")).toBe("unstable");
    expect(classifySignal(true, null)).toBe("unstable");
  });
  it("returns misconception when wrong + HIGH", () => {
    expect(classifySignal(false, "HIGH")).toBe("misconception");
  });
  it("returns knowledgeGap otherwise", () => {
    expect(classifySignal(false, "LOW")).toBe("knowledgeGap");
    expect(classifySignal(null, null)).toBe("knowledgeGap");
  });
});

describe("aggregateAssessmentResults", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns a zero-shell when there are no graded attempts", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.assessmentAttempt.findMany).mockResolvedValue([] as never);

    const result = await aggregateAssessmentResults("a1");

    expect(result.attemptCount).toBe(0);
    expect(result.avgScore).toBeNull();
    expect(result.totalResponses).toBe(0);
    expect(result.questionStats).toEqual([]);
    expect(result.signalPct).toEqual({
      mastery: 0,
      unstable: 0,
      misconception: 0,
      knowledgeGap: 0,
    });
  });

  it("computes avgScore and signal counts that match the submissions-page inline logic", async () => {
    const { db } = await import("@/lib/db");
    // Three students, one question each; mirrors the loop in the submissions
    // page: avg of percentages + signal classification sums.
    const attempts = [
      {
        id: "att-1",
        percentage: 100,
        responses: [
          resp({ questionId: "q1", isCorrect: true, confidence: "HIGH", prompt: "P1" }),
        ],
      },
      {
        id: "att-2",
        percentage: 50,
        responses: [
          resp({ questionId: "q1", isCorrect: false, confidence: "HIGH", prompt: "P1", answer: "five" }),
        ],
      },
      {
        id: "att-3",
        percentage: 75,
        responses: [
          resp({ questionId: "q1", isCorrect: true, confidence: "LOW", prompt: "P1" }),
        ],
      },
    ];
    vi.mocked(db.assessmentAttempt.findMany).mockResolvedValue(attempts as never);

    const result = await aggregateAssessmentResults("a1");

    expect(result.attemptCount).toBe(3);
    expect(result.avgScore).toBe(75); // Math.round((100+50+75)/3) = 75
    expect(result.totalResponses).toBe(3);
    expect(result.signals).toEqual({
      mastery: 1,
      unstable: 1,
      misconception: 1,
      knowledgeGap: 0,
    });
    // signalPct is rounded per slot (matches submissions page rounding).
    expect(result.signalPct.mastery).toBe(33);
    expect(result.signalPct.misconception).toBe(33);
  });

  it("computes per-question accuracy and sorts hardest-first", async () => {
    const { db } = await import("@/lib/db");
    const attempts = [
      {
        id: "att-1",
        percentage: 100,
        responses: [
          resp({ questionId: "q1", prompt: "Easy Q", isCorrect: true, confidence: "HIGH" }),
          resp({ questionId: "q2", prompt: "Hard Q", isCorrect: false, confidence: "HIGH", answer: "wrong-a" }),
        ],
      },
      {
        id: "att-2",
        percentage: 100,
        responses: [
          resp({ questionId: "q1", prompt: "Easy Q", isCorrect: true, confidence: "HIGH" }),
          resp({ questionId: "q2", prompt: "Hard Q", isCorrect: false, confidence: "HIGH", answer: "wrong-a" }),
        ],
      },
    ];
    vi.mocked(db.assessmentAttempt.findMany).mockResolvedValue(attempts as never);

    const result = await aggregateAssessmentResults("a1");

    expect(result.questionStats).toHaveLength(2);
    expect(result.questionStats[0].prompt).toBe("Hard Q"); // hardest first
    expect(result.questionStats[0].accuracy).toBe(0);
    expect(result.questionStats[0].misconceptions).toBe(2);
    expect(result.questionStats[0].commonWrongAnswers).toContain("wrong-a");
    expect(result.questionStats[1].prompt).toBe("Easy Q");
    expect(result.questionStats[1].accuracy).toBe(100);
  });

  it("tallies weakConcepts / weakTopics only from wrong responses", async () => {
    const { db } = await import("@/lib/db");
    const attempts = [
      {
        id: "att-1",
        percentage: 50,
        responses: [
          resp({
            questionId: "q1",
            prompt: "Q1",
            isCorrect: false,
            concepts: ["Photosynthesis"],
            topics: ["Biology"],
          }),
          resp({
            questionId: "q2",
            prompt: "Q2",
            isCorrect: true,
            concepts: ["Respiration"],
            topics: ["Biology"],
          }),
        ],
      },
    ];
    vi.mocked(db.assessmentAttempt.findMany).mockResolvedValue(attempts as never);

    const result = await aggregateAssessmentResults("a1");

    // Only the wrong response's concepts/topics count.
    expect(result.weakConcepts.find((c) => c.concept === "Photosynthesis")).toBeTruthy();
    expect(result.weakConcepts.find((c) => c.concept === "Respiration")).toBeUndefined();
    expect(result.weakTopics.find((t) => t.topic === "Biology")?.wrongCount).toBe(1);
  });

  it("aggregates errorType counts per question and class-wide", async () => {
    const { db } = await import("@/lib/db");
    const attempts = [
      {
        id: "att-1",
        percentage: 0,
        responses: [
          resp({ questionId: "q1", prompt: "Q1", isCorrect: false, errorType: "CONCEPTUAL_ERROR" }),
        ],
      },
      {
        id: "att-2",
        percentage: 0,
        responses: [
          resp({ questionId: "q1", prompt: "Q1", isCorrect: false, errorType: "CONCEPTUAL_ERROR" }),
        ],
      },
      {
        id: "att-3",
        percentage: 0,
        responses: [
          resp({ questionId: "q1", prompt: "Q1", isCorrect: false, errorType: "CALCULATION_ERROR" }),
        ],
      },
    ];
    vi.mocked(db.assessmentAttempt.findMany).mockResolvedValue(attempts as never);

    const result = await aggregateAssessmentResults("a1");

    expect(result.topErrorTypes[0]).toEqual({
      errorType: "CONCEPTUAL_ERROR",
      count: 2,
    });
    expect(result.questionStats[0].topErrorTypes).toEqual([
      { errorType: "CONCEPTUAL_ERROR", count: 2 },
      { errorType: "CALCULATION_ERROR", count: 1 },
    ]);
  });
});
