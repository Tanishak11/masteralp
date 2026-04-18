import { describe, it, expect } from "vitest";
import {
  buildQuestionSystemPrompt,
  buildQuestionUserPrompt,
  rigorClause,
  bloomAnchoredDifficultyClause,
  emphasisClause,
} from "@/lib/services/prompts/question-prompts";
import { buildCriticSystemPrompt } from "@/lib/services/prompts/critic-prompts";
import type { QuestionPlan } from "@/lib/services/assessment-planner";
import type { AssessableUnit } from "@/lib/services/assessable-units";
import type {
  ProfessorGuidance,
  PolicyRules,
} from "@/lib/services/assessment-generation";

const UNIT: AssessableUnit = {
  id: "u1",
  type: "DEFINITION",
  title: "Program counter",
  fact: "The program counter holds the address of the next instruction to execute.",
  questionShape: "What does the program counter store?",
  topic: "Processor internals",
  concept: "Program counter",
  sourceChunkIds: ["chunk-1"],
  worthiness: 0.9,
  suggestedDifficulty: "EASY",
  cognitiveLevel: "UNDERSTAND",
  commonMisconception: "Confuses program counter with stack pointer",
};

function slot(overrides: Partial<QuestionPlan> = {}): QuestionPlan {
  return {
    slotId: "slot-0000",
    order: 0,
    type: "MULTIPLE_CHOICE",
    difficulty: "EASY",
    cognitiveLevel: "UNDERSTAND",
    rigorBoost: 1,
    unit: UNIT,
    points: 1,
    isImportantTopic: true,
    emphasisArea: "CONCEPTUAL",
    angle: "primary",
    isReuse: false,
    ...overrides,
  };
}

const GUIDANCE: ProfessorGuidance = {
  importantTopics: "Processor internals",
  rigorLevel: "HIGH",
  emphasisAreas: ["CONCEPTUAL"],
  requiredTopics: "",
  excludedTopics: "",
  questionTypes: ["MULTIPLE_CHOICE"],
  difficultyDistribution: "BALANCED",
  commonMistakes: "",
  questionCount: 10,
  additionalNotes: "",
};

const POLICY: PolicyRules = {
  assessmentStyle: "",
  noTrickQuestions: true,
  avoidUntaughtContent: true,
  alignToSyllabus: true,
  emphasizeApplication: false,
  includeCumulativeReview: false,
  difficultyConstraints: "",
  questionTypeConstraints: "",
  gradingPhilosophy: "",
  additionalRules: "",
};

// ── System prompt ──

describe("buildQuestionSystemPrompt", () => {
  it("pins type, difficulty, and slot id in the MC prompt", () => {
    const p = buildQuestionSystemPrompt(slot());
    expect(p).toContain("type: MULTIPLE_CHOICE");
    expect(p).toContain("difficulty: EASY");
    expect(p).toContain("slotId: slot-0000");
  });

  it("includes MC-specific distractor rules only for MC", () => {
    const mc = buildQuestionSystemPrompt(slot());
    expect(mc).toContain("PROCEDURAL slip");
    expect(mc).toContain("TERMINOLOGY confusion");

    const sa = buildQuestionSystemPrompt(
      slot({ type: "SHORT_ANSWER" })
    );
    expect(sa).not.toContain("PROCEDURAL slip");
    expect(sa).toContain("acceptedAnswers");
  });

  it("tells LLM to return error JSON when slot cannot be honored", () => {
    const p = buildQuestionSystemPrompt(slot());
    expect(p).toContain('"error":');
  });

  it("embeds the TF pinCorrectBool=false instruction when set", () => {
    const p = buildQuestionSystemPrompt(
      slot({
        type: "TRUE_FALSE",
        pinCorrectBool: false,
      })
    );
    expect(p).toContain("CORRECT ANSWER IS FALSE");
  });
});

// ── User prompt ──

describe("buildQuestionUserPrompt", () => {
  it("includes the unit block and citation rules", () => {
    const s = slot();
    const p = buildQuestionUserPrompt({
      slot: s,
      unit: UNIT,
      guidance: GUIDANCE,
      policy: POLICY,
      intelligenceContext: "",
      coverageBrief: "",
      materialTitles: ["Chapter 3"],
    });
    expect(p).toContain("UNIT FOR THIS SLOT");
    expect(p).toContain(UNIT.title);
    expect(p).toContain("CITATION");
    expect(p).toContain("Chapter 3");
  });

  it("excludes intelligenceContext and coverageBrief to save tokens", () => {
    // Token-reduction: v2 planner already picks the unit, so these are
    // redundant at per-slot granularity. Assert they're NOT leaking back in.
    const p = buildQuestionUserPrompt({
      slot: slot(),
      unit: UNIT,
      guidance: GUIDANCE,
      policy: POLICY,
      intelligenceContext:
        "--- AI-EXTRACTED MATERIAL INTELLIGENCE --- SUMMARY: foo bar baz",
      coverageBrief: "--- GROUNDING BRIEF (topic → best chunks) --- - foo",
      materialTitles: ["x"],
    });
    expect(p).not.toContain("MATERIAL INTELLIGENCE");
    expect(p).not.toContain("GROUNDING BRIEF");
  });

  it("slims guidance block: drops rigorLevel/difficultyDistribution/emphasisAreas duplicated in slot spec", () => {
    const p = buildQuestionUserPrompt({
      slot: slot(),
      unit: UNIT,
      guidance: GUIDANCE,
      policy: POLICY,
      intelligenceContext: "",
      coverageBrief: "",
      materialTitles: [],
    });
    expect(p).not.toMatch(/Rigor level:/);
    expect(p).not.toMatch(/Difficulty distribution \(assessment-wide\):/);
    expect(p).not.toMatch(/Emphasis areas:/);
  });

  it("appends REVISION NOTES when regenerating", () => {
    const p = buildQuestionUserPrompt({
      slot: slot(),
      unit: UNIT,
      guidance: GUIDANCE,
      policy: POLICY,
      intelligenceContext: "",
      coverageBrief: "",
      materialTitles: [],
      revisionNotes: "Fix the distractor length imbalance.",
    });
    expect(p).toContain("REVISION NOTES");
    expect(p).toContain("distractor length imbalance");
  });
});

// ── Clause helpers ──

describe("clause helpers", () => {
  it("rigorClause escalates with level", () => {
    expect(rigorClause(0)).toContain("Low");
    expect(rigorClause(3)).toContain("Very high");
    expect(rigorClause(3)).toContain("transfer");
  });

  it("bloomAnchoredDifficultyClause matches difficulty", () => {
    expect(bloomAnchoredDifficultyClause("EASY", "RECALL")).toContain("EASY");
    expect(bloomAnchoredDifficultyClause("HARD", "EVALUATE")).toContain("HARD");
    expect(bloomAnchoredDifficultyClause("HARD", "EVALUATE")).toContain(
      "multi-step"
    );
  });

  it("emphasisClause DIAGNOSTIC embeds misconception rule", () => {
    const s = emphasisClause("DIAGNOSTIC", "MEDIUM");
    expect(s).toContain("commonMisconception");
    expect(s.toLowerCase()).toContain("correct the unit");
  });
});

// ── Prompt-cache-friendly structure ──

describe("buildQuestionSystemPrompt — cache-friendly layout", () => {
  it("puts invariant rules before slot-specific spec", () => {
    const p = buildQuestionSystemPrompt(slot());
    const coreIdx = p.indexOf("CORE RULES");
    const slotIdx = p.indexOf("SLOT SPECIFICATION");
    expect(coreIdx).toBeGreaterThanOrEqual(0);
    expect(slotIdx).toBeGreaterThan(coreIdx);
  });

  it("MC and SA of different slots share the same invariant prefix", () => {
    const a = buildQuestionSystemPrompt(slot({ slotId: "slot-a", order: 0 }));
    const b = buildQuestionSystemPrompt(slot({ slotId: "slot-b", order: 1 }));
    // Find the shared prefix up to the first slot-specific token (the
    // slotId). Everything before "SLOT SPECIFICATION" must be identical.
    const prefixA = a.slice(0, a.indexOf("SLOT SPECIFICATION"));
    const prefixB = b.slice(0, b.indexOf("SLOT SPECIFICATION"));
    expect(prefixA).toBe(prefixB);
    expect(prefixA.length).toBeGreaterThan(1500); // char-level — >~350 tokens
  });
});

// ── Critic prompt ──

describe("buildCriticSystemPrompt", () => {
  it("names all six judging dimensions", () => {
    const p = buildCriticSystemPrompt();
    for (const dim of [
      "relevance",
      "clarity",
      "distractor_quality",
      "difficulty_alignment",
      "answer_correctness",
      "concept_specificity",
    ]) {
      expect(p).toContain(dim);
    }
  });

  it("documents verdict rules", () => {
    const p = buildCriticSystemPrompt();
    expect(p).toContain('"pass"');
    expect(p).toContain('"revise"');
    expect(p).toContain('"reject"');
  });
});
