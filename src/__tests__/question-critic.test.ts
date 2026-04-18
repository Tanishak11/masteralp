import { describe, it, expect } from "vitest";
import {
  criticProgrammatic,
  criticBatchLLM,
  similarity,
} from "@/lib/services/question-critic";
import type { AIProvider, GenerateTextOptions } from "@/lib/ai/provider";
import type { AssessableUnit } from "@/lib/services/assessable-units";
import type { QuestionPlan } from "@/lib/services/assessment-planner";
import type { GeneratedAssessmentQuestion } from "@/lib/services/assessment-generation";

// ── Fixtures ──

function makeUnit(): AssessableUnit {
  return {
    id: "u1",
    type: "DEFINITION",
    title: "Write-back cache policy",
    fact: "A write-back cache policy delays writes to main memory until the cache line is evicted.",
    questionShape: "What is a write-back cache policy?",
    topic: "Memory hierarchy",
    concept: "Write-back cache policy",
    sourceChunkIds: ["chunk-a", "chunk-b"],
    worthiness: 0.85,
    suggestedDifficulty: "MEDIUM",
    cognitiveLevel: "UNDERSTAND",
    commonMisconception:
      "Confuses write-back with write-through (which updates main memory immediately).",
  };
}

function makeSlot(
  overrides: Partial<QuestionPlan> = {}
): QuestionPlan {
  const u = makeUnit();
  return {
    slotId: "slot-0000",
    order: 0,
    type: "MULTIPLE_CHOICE",
    difficulty: "MEDIUM",
    cognitiveLevel: "APPLY",
    rigorBoost: 1,
    unit: u,
    points: 2,
    isImportantTopic: false,
    emphasisArea: "CONCEPTUAL",
    angle: "primary",
    isReuse: false,
    ...overrides,
  };
}

function makeGoodMCQuestion(): GeneratedAssessmentQuestion {
  return {
    type: "MULTIPLE_CHOICE",
    prompt:
      "A processor uses a write-back cache policy. When does main memory get updated with a modified cache line?",
    options: [
      "Immediately on every write to the cache line in main memory",
      "Only when the cache line is evicted from the processor cache",
      "Only during explicit flush instructions issued by the operating",
      "At the end of every instruction that touches the cache memory",
    ],
    answerKey: { correctIndex: 1 },
    explanation:
      "Write-back delays updates until eviction; this is the defining behavior from chunk-a.",
    difficulty: "MEDIUM",
    points: 2,
    topic: "Memory hierarchy",
    concept: "Write-back cache policy",
    sourceReference: "Memory hierarchy chapter",
    sourceChunks: ["chunk-a"],
    rationale: "Tests the core fact of write-back policy.",
    questionCategory: "FOUNDATIONAL",
    isHighPriority: false,
    planSlotId: "slot-0000",
  };
}

// ── Tests ──

describe("criticProgrammatic — passes a clean question", () => {
  it("returns pass verdict when everything is right", () => {
    const j = criticProgrammatic(makeGoodMCQuestion(), makeSlot(), makeUnit());
    expect(j.verdict).toBe("pass");
    expect(j.findings.filter((f) => f.severity === "fail")).toHaveLength(0);
  });
});

describe("criticProgrammatic — fails on rule violations", () => {
  it("fails on type mismatch", () => {
    const slot = makeSlot({ type: "SHORT_ANSWER" });
    const j = criticProgrammatic(makeGoodMCQuestion(), slot, makeUnit());
    expect(j.verdict).toBe("revise");
    expect(j.findings.some((f) => f.code === "type_mismatch")).toBe(true);
  });

  it("fails on difficulty mismatch", () => {
    const slot = makeSlot({ difficulty: "HARD" });
    const j = criticProgrammatic(makeGoodMCQuestion(), slot, makeUnit());
    expect(j.findings.some((f) => f.code === "difficulty_mismatch")).toBe(true);
  });

  it("fails when sourceChunks don't intersect unit's chunk ids", () => {
    const q = makeGoodMCQuestion();
    q.sourceChunks = ["fabricated-chunk"];
    const j = criticProgrammatic(q, makeSlot(), makeUnit());
    expect(j.findings.some((f) => f.code === "unit_citation_missing")).toBe(true);
  });

  it("fails when prompt doesn't name the unit concept", () => {
    const q = makeGoodMCQuestion();
    q.prompt = "What does this section describe? Pick the best answer.";
    const j = criticProgrammatic(q, makeSlot(), makeUnit());
    expect(j.findings.some((f) => f.code === "stem_does_not_name_concept")).toBe(true);
  });

  it("fails on length-imbalanced distractors", () => {
    const q = makeGoodMCQuestion();
    q.options = [
      "Short",
      "Short",
      "Short",
      "A very much longer option that clearly dwarfs the others by a wide margin of characters",
    ];
    q.answerKey = { correctIndex: 3 };
    const j = criticProgrammatic(q, makeSlot(), makeUnit());
    expect(j.findings.some((f) => f.code === "distractor_length_variance")).toBe(true);
  });

  it("fails on near-duplicate distractors", () => {
    const q = makeGoodMCQuestion();
    q.options = [
      "The cache updates main memory only when the line is evicted from cache",
      "The cache updates main memory only when the line is evicted from cache!",
      "Main memory is updated on every write immediately without delay now",
      "Main memory is never updated during program execution ever at all",
    ];
    q.answerKey = { correctIndex: 0 };
    const j = criticProgrammatic(q, makeSlot(), makeUnit());
    expect(j.findings.some((f) => f.code === "distractor_near_duplicate")).toBe(true);
  });

  it("fails on All/None of the above", () => {
    const q = makeGoodMCQuestion();
    q.options = [
      "On every write to the cache line in the L1 data cache region",
      "Only when the cache line is evicted from the cache eventually",
      "During explicit flush instructions issued by the operating system",
      "None of the above matches the write-back update timing policy",
    ];
    const j = criticProgrammatic(q, makeSlot(), makeUnit());
    expect(j.findings.some((f) => f.code === "banned_answer_marker")).toBe(true);
  });

  it("warns when EVALUATE slot prompt lacks decision verbs", () => {
    const slot = makeSlot({ cognitiveLevel: "EVALUATE", difficulty: "HARD" });
    const q = makeGoodMCQuestion();
    q.difficulty = "HARD";
    q.prompt = "Write-back cache policy refers to a specific update strategy in computer hardware.";
    const j = criticProgrammatic(q, slot, makeUnit());
    expect(j.findings.some((f) => f.code === "bloom_vs_prompt_mismatch")).toBe(true);
  });

  it("fails when TF pin is violated", () => {
    const slot = makeSlot({
      type: "TRUE_FALSE",
      pinCorrectBool: false,
    });
    const q: GeneratedAssessmentQuestion = {
      ...makeGoodMCQuestion(),
      type: "TRUE_FALSE",
      options: ["True", "False"],
      answerKey: { correct: true }, // violates pin
      prompt:
        "Write-back cache policy delays writes to main memory until the cache line is evicted.",
    };
    const j = criticProgrammatic(q, slot, makeUnit());
    expect(j.findings.some((f) => f.code === "tf_pin_violation")).toBe(true);
  });
});

// ── Batched LLM critic ──

function stubProvider(responseJSON: string | null): AIProvider {
  return {
    generateText: async (_opts: GenerateTextOptions) => responseJSON,
    generateExplanation: async () => "",
    generatePracticeQuestions: async () => [],
    generateTeacherSummary: async () => "",
  };
}

describe("criticBatchLLM", () => {
  it("maps each slotId to its verdict", async () => {
    const q1 = { ...makeGoodMCQuestion(), planSlotId: "slot-a" };
    const q2 = { ...makeGoodMCQuestion(), planSlotId: "slot-b" };
    const items = [
      { question: q1, slot: makeSlot({ slotId: "slot-a" }), unit: makeUnit() },
      { question: q2, slot: makeSlot({ slotId: "slot-b" }), unit: makeUnit() },
    ];
    const provider = stubProvider(
      JSON.stringify({
        judgments: [
          {
            slotId: "slot-a",
            verdict: "pass",
            dimensions: {
              relevance: 0.9, clarity: 0.9, distractor_quality: 0.9,
              difficulty_alignment: 0.9, answer_correctness: 0.9, concept_specificity: 0.9,
            },
            revisionNotes: "",
            findings: [],
          },
          {
            slotId: "slot-b",
            verdict: "revise",
            dimensions: {
              relevance: 0.9, clarity: 0.9, distractor_quality: 0.4,
              difficulty_alignment: 0.9, answer_correctness: 0.9, concept_specificity: 0.9,
            },
            revisionNotes: "Distractors are too similar.",
            findings: [{ code: "weak-distractors", severity: "warn", message: "fix" }],
          },
        ],
      })
    );
    const map = await criticBatchLLM(items, { provider });
    expect(map.size).toBe(2);
    expect(map.get("slot-a")?.verdict).toBe("pass");
    expect(map.get("slot-b")?.verdict).toBe("revise");
    expect(map.get("slot-b")?.revisionNotes).toContain("Distractors");
  });

  it("returns pass-through judgments when LLM response is unparseable", async () => {
    const items = [
      {
        question: makeGoodMCQuestion(),
        slot: makeSlot({ slotId: "slot-a" }),
        unit: makeUnit(),
      },
    ];
    const provider = stubProvider("{not valid json");
    const map = await criticBatchLLM(items, { provider });
    expect(map.size).toBe(1);
    const j = map.get("slot-a");
    expect(j?.verdict).toBe("pass");
    expect(
      j?.findings.some((f) => f.code === "critic_batch_parse_failed")
    ).toBe(true);
  });

  it("fills missing judgments with pass-through by slotId", async () => {
    const items = [
      { question: makeGoodMCQuestion(), slot: makeSlot({ slotId: "slot-a" }), unit: makeUnit() },
      { question: makeGoodMCQuestion(), slot: makeSlot({ slotId: "slot-b" }), unit: makeUnit() },
    ];
    // LLM only returned one judgment of the two.
    const provider = stubProvider(
      JSON.stringify({
        judgments: [
          {
            slotId: "slot-a",
            verdict: "pass",
            dimensions: {
              relevance: 1, clarity: 1, distractor_quality: 1,
              difficulty_alignment: 1, answer_correctness: 1, concept_specificity: 1,
            },
            revisionNotes: "",
            findings: [],
          },
        ],
      })
    );
    const map = await criticBatchLLM(items, { provider });
    expect(map.get("slot-a")?.verdict).toBe("pass");
    expect(map.get("slot-b")?.verdict).toBe("pass"); // pass-through
    expect(
      map.get("slot-b")?.findings.some((f) => f.code === "critic_batch_missing_judgment")
    ).toBe(true);
  });

  it("returns empty map for empty items array", async () => {
    const provider = stubProvider("{}");
    const map = await criticBatchLLM([], { provider });
    expect(map.size).toBe(0);
  });
});

// ── Similarity helper ──

describe("similarity (jaccard)", () => {
  it("returns 1 for identical strings", () => {
    expect(similarity("hello world", "hello world")).toBe(1);
  });

  it("returns 0 for disjoint token sets", () => {
    expect(similarity("abc def", "xyz qwe")).toBe(0);
  });

  it("returns ~0.5 for half-overlapping tokens", () => {
    const s = similarity("alpha beta", "beta gamma");
    expect(s).toBeGreaterThan(0.2);
    expect(s).toBeLessThan(0.5);
  });
});
