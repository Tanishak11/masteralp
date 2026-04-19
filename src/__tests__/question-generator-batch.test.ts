import { describe, it, expect } from "vitest";
import {
  generateQuestionsForSlotBatch,
  BATCH_MAX,
} from "@/lib/services/question-generator";
import type {
  AIProvider,
  GenerateTextOptions,
} from "@/lib/ai/provider";
import type { AssessableUnit } from "@/lib/services/assessable-units";
import type { QuestionPlan } from "@/lib/services/assessment-planner";
import type { GenerationContext } from "@/lib/services/question-generator";

// ── Fixtures ──

function makeUnit(id = "u1"): AssessableUnit {
  return {
    id,
    type: "DEFINITION",
    title: `Concept ${id}`,
    fact: `A ${id} is a conceptual placeholder used in tests to exercise the batched generation path without touching a real LLM.`,
    questionShape: `What is ${id}?`,
    topic: "Test topic",
    concept: `Concept ${id}`,
    sourceChunkIds: [`chunk-${id}`],
    worthiness: 0.8,
    suggestedDifficulty: "MEDIUM",
    cognitiveLevel: "UNDERSTAND",
    commonMisconception: `A typical ${id} misconception.`,
  };
}

function makeSlot(overrides: Partial<QuestionPlan> = {}): QuestionPlan {
  const unit = overrides.unit ?? makeUnit();
  return {
    slotId: "slot-0000",
    order: 0,
    type: "MULTIPLE_CHOICE",
    difficulty: "MEDIUM",
    cognitiveLevel: "APPLY",
    rigorBoost: 1,
    unit,
    points: 2,
    isImportantTopic: false,
    emphasisArea: "CONCEPTUAL",
    angle: "primary",
    isReuse: false,
    ...overrides,
  };
}

function mcQuestionPayload(
  slotId: string,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    slotId,
    type: "MULTIPLE_CHOICE",
    prompt: `Which option best describes ${slotId}?`,
    options: [
      "Option alpha — a plausible distractor for this slot id",
      "Option bravo — the correct answer grounded in the unit",
      "Option charlie — a terminology-confusion distractor",
      "Option delta — a procedural-slip distractor",
    ],
    answerKey: { correctIndex: 1 },
    explanation: "Grounded in the unit fact.",
    difficulty: "MEDIUM",
    points: 2,
    topic: "Test topic",
    concept: `Concept for ${slotId}`,
    sourceReference: "Test material",
    sourceChunks: ["chunk-u1"],
    rationale: "Exercises the batch path.",
    questionCategory: "FOUNDATIONAL",
    isHighPriority: false,
    planSlotId: slotId,
    ...overrides,
  };
}

function stubProvider(responseJSON: string | null): AIProvider {
  return {
    generateText: async (_opts: GenerateTextOptions) => responseJSON,
    generateExplanation: async () => "",
    generatePracticeQuestions: async () => [],
    generateTeacherSummary: async () => "",
  };
}

function makeCtx(): GenerationContext {
  return {
    assessmentId: "test-assessment",
    materialTitles: ["Test Material"],
    intelligenceContext: "",
    coverageBrief: "",
    guidance: {
      questionCount: 5,
      difficultyDistribution: "BALANCED",
      rigorLevel: "MEDIUM",
      emphasisAreas: [],
      questionTypes: ["MULTIPLE_CHOICE"],
      importantTopics: "",
      requiredTopics: "",
      excludedTopics: "",
      commonMistakes: "",
      additionalNotes: "",
    },
    policy: {
      noTrickQuestions: true,
      avoidUntaughtContent: true,
      alignToSyllabus: true,
      emphasizeApplication: false,
      includeCumulativeReview: false,
      assessmentStyle: "",
      difficultyConstraints: "",
      questionTypeConstraints: "",
      gradingPhilosophy: "",
      additionalRules: "",
    },
  };
}

// ── Tests ──

describe("generateQuestionsForSlotBatch", () => {
  it("returns all slots matched when LLM answers every item in order", async () => {
    const slots = [
      makeSlot({ slotId: "slot-a" }),
      makeSlot({ slotId: "slot-b" }),
      makeSlot({ slotId: "slot-c" }),
    ];
    const provider = stubProvider(
      JSON.stringify({
        questions: [
          mcQuestionPayload("slot-a"),
          mcQuestionPayload("slot-b"),
          mcQuestionPayload("slot-c"),
        ],
      })
    );
    const { results, matched, batchFallbackReason } =
      await generateQuestionsForSlotBatch(slots, makeCtx(), { provider });

    expect(matched).toBe(3);
    expect(batchFallbackReason).toBeUndefined();
    expect(results).toHaveLength(3);
    expect(results.map((r) => r.slot.slotId)).toEqual([
      "slot-a",
      "slot-b",
      "slot-c",
    ]);
    expect(results.every((r) => r.question !== null)).toBe(true);
    expect(results.every((r) => r.question?.planSlotId === r.slot.slotId)).toBe(
      true
    );
  });

  it("matches by slotId, not by array order (reordered response)", async () => {
    const slots = [
      makeSlot({ slotId: "slot-a" }),
      makeSlot({ slotId: "slot-b" }),
      makeSlot({ slotId: "slot-c" }),
    ];
    const provider = stubProvider(
      JSON.stringify({
        questions: [
          mcQuestionPayload("slot-c"), // out of order
          mcQuestionPayload("slot-a"),
          mcQuestionPayload("slot-b"),
        ],
      })
    );
    const { results, matched } = await generateQuestionsForSlotBatch(
      slots,
      makeCtx(),
      { provider }
    );
    expect(matched).toBe(3);
    // Results preserve INPUT order, not LLM-return order.
    expect(results.map((r) => r.slot.slotId)).toEqual([
      "slot-a",
      "slot-b",
      "slot-c",
    ]);
    // And each slot gets its own question (planSlotId matches slotId).
    for (const r of results) {
      expect(r.question?.planSlotId).toBe(r.slot.slotId);
    }
  });

  it("marks missing slotId entries as null so caller can fall back per-slot", async () => {
    const slots = [
      makeSlot({ slotId: "slot-a" }),
      makeSlot({ slotId: "slot-b" }),
      makeSlot({ slotId: "slot-c" }),
    ];
    const provider = stubProvider(
      JSON.stringify({
        // Missing slot-b entirely.
        questions: [mcQuestionPayload("slot-a"), mcQuestionPayload("slot-c")],
      })
    );
    const { results, matched, batchFallbackReason } =
      await generateQuestionsForSlotBatch(slots, makeCtx(), { provider });
    expect(matched).toBe(2);
    // 2/3 ≈ 0.67 ≥ 0.6 → NOT a whole-batch fallback.
    expect(batchFallbackReason).toBeUndefined();
    const byId = new Map(results.map((r) => [r.slot.slotId, r]));
    expect(byId.get("slot-a")?.question).toBeTruthy();
    expect(byId.get("slot-b")?.question).toBeNull();
    expect(byId.get("slot-b")?.lastError).toBe("batch_missing_slotId");
    expect(byId.get("slot-c")?.question).toBeTruthy();
  });

  it("flags whole-batch fallback when malformed JSON is returned", async () => {
    const slots = [
      makeSlot({ slotId: "slot-a" }),
      makeSlot({ slotId: "slot-b" }),
    ];
    const provider = stubProvider("{not valid json");
    const { results, matched, batchFallbackReason } =
      await generateQuestionsForSlotBatch(slots, makeCtx(), { provider });
    expect(matched).toBe(0);
    expect(batchFallbackReason).toBe("batch_json_parse_failed");
    expect(results).toHaveLength(2);
    expect(results.every((r) => r.question === null)).toBe(true);
    expect(
      results.every((r) =>
        (r.lastError ?? "").startsWith("batch_json_parse_failed")
      )
    ).toBe(true);
  });

  it("flags whole-batch fallback when LLM throws", async () => {
    const slots = [makeSlot({ slotId: "slot-a" })];
    const provider: AIProvider = {
      generateText: async () => {
        throw new Error("simulated 429");
      },
      generateExplanation: async () => "",
      generatePracticeQuestions: async () => [],
      generateTeacherSummary: async () => "",
    };
    const { results, matched, batchFallbackReason } =
      await generateQuestionsForSlotBatch(slots, makeCtx(), { provider });
    expect(matched).toBe(0);
    expect(batchFallbackReason).toBe("batch_llm_threw");
    expect(results[0].question).toBeNull();
    expect(results[0].lastError).toContain("simulated 429");
  });

  it("marks type-mismatched items null so caller can retry them per-slot", async () => {
    const slots = [
      makeSlot({ slotId: "slot-a" }),
      makeSlot({ slotId: "slot-b" }),
      makeSlot({ slotId: "slot-c" }),
    ];
    const provider = stubProvider(
      JSON.stringify({
        questions: [
          mcQuestionPayload("slot-a"),
          // slot-b: model returned wrong type → should be null + specific error
          mcQuestionPayload("slot-b", { type: "TRUE_FALSE" }),
          mcQuestionPayload("slot-c"),
        ],
      })
    );
    const { results, matched } = await generateQuestionsForSlotBatch(
      slots,
      makeCtx(),
      { provider }
    );
    expect(matched).toBe(2);
    const byId = new Map(results.map((r) => [r.slot.slotId, r]));
    expect(byId.get("slot-a")?.question).toBeTruthy();
    expect(byId.get("slot-b")?.question).toBeNull();
    expect(byId.get("slot-b")?.lastError).toContain("batch_type_mismatch");
    expect(byId.get("slot-c")?.question).toBeTruthy();
  });

  it("sets batch_low_salvage_ratio when matched < 60% of requested", async () => {
    const slots = [
      makeSlot({ slotId: "slot-a" }),
      makeSlot({ slotId: "slot-b" }),
      makeSlot({ slotId: "slot-c" }),
      makeSlot({ slotId: "slot-d" }),
      makeSlot({ slotId: "slot-e" }),
    ];
    // Only 2/5 = 40% salvaged → fallback.
    const provider = stubProvider(
      JSON.stringify({
        questions: [mcQuestionPayload("slot-a"), mcQuestionPayload("slot-b")],
      })
    );
    const { matched, batchFallbackReason } =
      await generateQuestionsForSlotBatch(slots, makeCtx(), { provider });
    expect(matched).toBe(2);
    expect(batchFallbackReason).toBe("batch_low_salvage_ratio");
  });

  it("accepts planSlotId as an alias for slotId when matching", async () => {
    const slots = [makeSlot({ slotId: "slot-a" })];
    const payload = mcQuestionPayload("slot-a");
    delete (payload as Record<string, unknown>).slotId;
    // Only planSlotId is set — the batch matcher should still find it.
    const provider = stubProvider(
      JSON.stringify({ questions: [payload] })
    );
    const { matched } = await generateQuestionsForSlotBatch(slots, makeCtx(), {
      provider,
    });
    expect(matched).toBe(1);
  });

  it("throws when called with more slots than BATCH_MAX", async () => {
    const slots = Array.from({ length: BATCH_MAX + 1 }, (_, i) =>
      makeSlot({ slotId: `slot-${i}` })
    );
    await expect(
      generateQuestionsForSlotBatch(slots, makeCtx(), {
        provider: stubProvider("{}"),
      })
    ).rejects.toThrow(/BATCH_MAX/);
  });

  it("throws when slots have mixed types", async () => {
    const slots = [
      makeSlot({ slotId: "slot-a", type: "MULTIPLE_CHOICE" }),
      makeSlot({ slotId: "slot-b", type: "TRUE_FALSE" }),
    ];
    await expect(
      generateQuestionsForSlotBatch(slots, makeCtx(), {
        provider: stubProvider("{}"),
      })
    ).rejects.toThrow(/mixed types/);
  });

  it("returns empty results for an empty slot list without calling the LLM", async () => {
    let called = false;
    const provider: AIProvider = {
      generateText: async () => {
        called = true;
        return "{}";
      },
      generateExplanation: async () => "",
      generatePracticeQuestions: async () => [],
      generateTeacherSummary: async () => "",
    };
    const { results, matched } = await generateQuestionsForSlotBatch(
      [],
      makeCtx(),
      { provider }
    );
    expect(results).toEqual([]);
    expect(matched).toBe(0);
    expect(called).toBe(false);
  });
});
