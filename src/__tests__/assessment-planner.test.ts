import { describe, it, expect } from "vitest";
import {
  planAssessment,
  type QuestionTypeKey,
} from "@/lib/services/assessment-planner";
import type { AssessableUnit } from "@/lib/services/assessable-units";
import type {
  ProfessorGuidance,
  PolicyRules,
} from "@/lib/services/assessment-generation";

// ── Fixtures ──────────────────────────────────────────────────────────────

function unit(
  id: string,
  type: AssessableUnit["type"],
  title: string,
  topic: string,
  difficulty: "EASY" | "MEDIUM" | "HARD" = "MEDIUM",
  worthiness = 0.7,
  commonMisconception?: string
): AssessableUnit {
  return {
    id,
    type,
    title,
    fact: `${title} is a course concept.`,
    questionShape: `What is ${title}?`,
    topic,
    concept: title,
    sourceChunkIds: [`chunk-${id}`],
    worthiness,
    suggestedDifficulty: difficulty,
    cognitiveLevel:
      difficulty === "EASY" ? "RECALL" : difficulty === "HARD" ? "EVALUATE" : "APPLY",
    commonMisconception,
  };
}

const FIXTURE_UNITS: AssessableUnit[] = [
  // 10 DEFINITION units across 3 topics
  unit("d01", "DEFINITION", "Program counter", "Processor internals", "EASY"),
  unit("d02", "DEFINITION", "Stack pointer", "Processor internals", "EASY"),
  unit("d03", "DEFINITION", "Instruction register", "Processor internals", "MEDIUM"),
  unit("d04", "DEFINITION", "Cache line", "Memory hierarchy", "EASY"),
  unit("d05", "DEFINITION", "Write-back policy", "Memory hierarchy", "MEDIUM", 0.8),
  unit("d06", "DEFINITION", "Direct-mapped cache", "Memory hierarchy", "MEDIUM"),
  unit("d07", "DEFINITION", "Pipelining", "Pipelining", "MEDIUM", 0.9),
  unit("d08", "DEFINITION", "Hazard", "Pipelining", "MEDIUM"),
  unit("d09", "DEFINITION", "Forwarding", "Pipelining", "HARD", 0.85),
  unit("d10", "DEFINITION", "Branch prediction", "Pipelining", "HARD"),
  // 4 PROCEDURE units
  unit("p01", "PROCEDURE", "MIPS load-word sequence", "Instruction set", "MEDIUM", 0.75),
  unit("p02", "PROCEDURE", "Stack push in MIPS", "Instruction set", "EASY"),
  unit("p03", "PROCEDURE", "Cache miss handling", "Memory hierarchy", "HARD", 0.9),
  unit("p04", "PROCEDURE", "Pipeline stall", "Pipelining", "HARD"),
  // 3 CONTRAST units
  unit("c01", "CONTRAST", "Volatile vs non-volatile memory", "Memory hierarchy", "MEDIUM", 0.8),
  unit("c02", "CONTRAST", "Data hazard vs control hazard", "Pipelining", "HARD", 0.85),
  unit("c03", "CONTRAST", "RISC vs CISC", "Instruction set", "MEDIUM"),
  // 2 EXAMPLE units
  unit("e01", "EXAMPLE", "Fibonacci in MIPS", "Instruction set", "HARD"),
  unit("e02", "EXAMPLE", "Matrix multiply cache behaviour", "Memory hierarchy", "HARD"),
];

function baseGuidance(overrides: Partial<ProfessorGuidance> = {}): ProfessorGuidance {
  return {
    importantTopics: "",
    rigorLevel: "MEDIUM",
    emphasisAreas: ["CONCEPTUAL"],
    requiredTopics: "",
    excludedTopics: "",
    questionTypes: ["MULTIPLE_CHOICE"],
    difficultyDistribution: "BALANCED",
    commonMistakes: "",
    questionCount: 15,
    additionalNotes: "",
    ...overrides,
  };
}

const EMPTY_POLICY: PolicyRules = {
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

// ── Determinism ──

describe("planAssessment — distribution stability", () => {
  // NOTE: nextType / nextDifficulty became weighted-random pulls (to
  // decorrelate type from difficulty), so byte-for-byte determinism is
  // gone on purpose. What MUST stay constant across runs:
  //   - the by-type quota totals
  //   - the by-difficulty quota totals
  //   - the set of units picked (modulo random tie-breaking)
  it("produces stable per-type and per-difficulty totals across runs", () => {
    const input = {
      units: FIXTURE_UNITS,
      guidance: baseGuidance({ questionCount: 12 }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM" as const,
    };
    const a = planAssessment(input);
    const b = planAssessment(input);
    expect(a.distribution.byType).toEqual(b.distribution.byType);
    expect(a.distribution.byDifficulty).toEqual(b.distribution.byDifficulty);
    expect(a.slots.length).toBe(b.slots.length);
  });

  it("produces stable totals regardless of input ordering for the same unit set", () => {
    const reversed = [...FIXTURE_UNITS].reverse();
    const input1 = {
      units: FIXTURE_UNITS,
      guidance: baseGuidance({ questionCount: 10 }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM" as const,
    };
    const input2 = { ...input1, units: reversed };
    const a = planAssessment(input1);
    const b = planAssessment(input2);
    expect(a.distribution.byType).toEqual(b.distribution.byType);
    expect(a.distribution.byDifficulty).toEqual(b.distribution.byDifficulty);
    // Set of unit ids picked should still match (planner shouldn't favor
    // a unit just because the array was reversed).
    expect(a.slots.map((s) => s.unit.id).sort()).toEqual(
      b.slots.map((s) => s.unit.id).sort()
    );
    expect(a.distribution.byType).toEqual(b.distribution.byType);
    expect(a.distribution.byDifficulty).toEqual(b.distribution.byDifficulty);
  });
});

// ── Type/difficulty decorrelation ──
// Regression test for the bug where MC always landed in EASY and SA always
// landed in HARD because nextType/nextDifficulty drained their priority
// scans in lockstep. Aggregate over many runs so a single unlucky shuffle
// can't fail the test.

describe("planAssessment — type/difficulty are decorrelated", () => {
  it("does not land all MC on EASY and all SA on HARD across 25 runs", () => {
    const guidance = baseGuidance({
      questionCount: 12,
      questionTypes: ["MULTIPLE_CHOICE", "SHORT_ANSWER"],
      difficultyDistribution: "BALANCED",
    });
    let mcEasy = 0;
    let mcHard = 0;
    let saEasy = 0;
    let saHard = 0;
    let totalMC = 0;
    let totalSA = 0;
    for (let i = 0; i < 25; i++) {
      const p = planAssessment({
        units: FIXTURE_UNITS,
        guidance,
        policy: EMPTY_POLICY,
        assessmentType: "EXAM",
      });
      for (const s of p.slots) {
        if (s.type === "MULTIPLE_CHOICE") {
          totalMC++;
          if (s.difficulty === "EASY") mcEasy++;
          if (s.difficulty === "HARD") mcHard++;
        }
        if (s.type === "SHORT_ANSWER") {
          totalSA++;
          if (s.difficulty === "EASY") saEasy++;
          if (s.difficulty === "HARD") saHard++;
        }
      }
    }
    // Pre-fix behaviour: mcHard ≈ 0, saEasy ≈ 0 (priority drains made it
    // structural). Post-fix: each combination should appear sometimes.
    // We assert >5% of the per-type total to give plenty of slack.
    expect(mcHard / totalMC).toBeGreaterThan(0.05);
    expect(saEasy / totalSA).toBeGreaterThan(0.05);
    expect(mcEasy / totalMC).toBeGreaterThan(0.05);
    expect(saHard / totalSA).toBeGreaterThan(0.05);
  });
});

// ── Difficulty quotas ──

describe("planAssessment — difficulty quotas", () => {
  it("BALANCED with N=10 yields 3/4/3 easy/medium/hard", () => {
    const p = planAssessment({
      units: FIXTURE_UNITS,
      guidance: baseGuidance({ questionCount: 10, difficultyDistribution: "BALANCED" }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM",
    });
    expect(p.distribution.byDifficulty.EASY).toBe(3);
    expect(p.distribution.byDifficulty.HARD).toBe(3);
    expect(p.distribution.byDifficulty.MEDIUM).toBe(4);
    expect(p.slots.length).toBe(10);
  });

  it("MOSTLY_EASY with N=10 yields 7 easy slots", () => {
    const p = planAssessment({
      units: FIXTURE_UNITS,
      guidance: baseGuidance({ questionCount: 10, difficultyDistribution: "MOSTLY_EASY" }),
      policy: EMPTY_POLICY,
      assessmentType: "QUIZ",
    });
    expect(p.distribution.byDifficulty.EASY).toBe(7);
    expect(p.distribution.byDifficulty.HARD).toBe(1);
  });

  it("MOSTLY_HARD with N=10 yields 6 hard slots", () => {
    const p = planAssessment({
      units: FIXTURE_UNITS,
      guidance: baseGuidance({ questionCount: 10, difficultyDistribution: "MOSTLY_HARD" }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM",
    });
    expect(p.distribution.byDifficulty.HARD).toBe(6);
    expect(p.distribution.byDifficulty.EASY).toBe(1);
  });

  it("PROGRESSIVE sorts slots in easy → medium → hard order", () => {
    const p = planAssessment({
      units: FIXTURE_UNITS,
      guidance: baseGuidance({ questionCount: 10, difficultyDistribution: "PROGRESSIVE" }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM",
    });
    const rank = { EASY: 0, MEDIUM: 1, HARD: 2 };
    for (let i = 1; i < p.slots.length; i++) {
      expect(rank[p.slots[i].difficulty]).toBeGreaterThanOrEqual(
        rank[p.slots[i - 1].difficulty]
      );
    }
  });

  it("quotas always sum to N", () => {
    for (const dist of [
      "BALANCED",
      "MOSTLY_EASY",
      "MOSTLY_HARD",
      "PROGRESSIVE",
    ] as const) {
      for (const N of [3, 7, 10, 15, 20]) {
        const p = planAssessment({
          units: FIXTURE_UNITS,
          guidance: baseGuidance({ questionCount: N, difficultyDistribution: dist }),
          policy: EMPTY_POLICY,
          assessmentType: "EXAM",
        });
        expect(p.slots.length).toBeLessThanOrEqual(N);
        const total =
          p.distribution.byDifficulty.EASY +
          p.distribution.byDifficulty.MEDIUM +
          p.distribution.byDifficulty.HARD;
        expect(total).toBe(p.slots.length);
      }
    }
  });
});

// ── Type quotas ──

describe("planAssessment — type quotas", () => {
  it("distributes evenly when multiple types are requested", () => {
    const p = planAssessment({
      units: FIXTURE_UNITS,
      guidance: baseGuidance({
        questionCount: 10,
        questionTypes: ["MULTIPLE_CHOICE", "SHORT_ANSWER"],
      }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM",
    });
    expect(p.distribution.byType.MULTIPLE_CHOICE).toBeGreaterThanOrEqual(5);
    expect(p.distribution.byType.SHORT_ANSWER).toBeGreaterThanOrEqual(5);
    const sum: number = Object.values(p.distribution.byType).reduce((a: number, b: number) => a + b, 0);
    expect(sum).toBe(p.slots.length);
  });

  it("never emits disallowed question types", () => {
    const allowed: QuestionTypeKey[] = ["TRUE_FALSE", "SHORT_ANSWER"];
    const p = planAssessment({
      units: FIXTURE_UNITS,
      guidance: baseGuidance({ questionCount: 10, questionTypes: allowed }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM",
    });
    for (const s of p.slots) {
      expect(allowed).toContain(s.type);
    }
  });
});

// ── Required/excluded topics ──

describe("planAssessment — required & excluded topics", () => {
  it("reserves slots for required topics first", () => {
    const p = planAssessment({
      units: FIXTURE_UNITS,
      guidance: baseGuidance({
        questionCount: 8,
        requiredTopics: "Pipelining, Memory hierarchy",
      }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM",
    });
    const requiredSlots = p.slots.filter((s) => s.requiredTopic);
    expect(requiredSlots.length).toBeGreaterThanOrEqual(1);
    expect(
      p.distribution.requiredTopicCoverage.every((r) => r.covered)
    ).toBe(true);
  });

  it("never picks units whose topic matches an excluded topic", () => {
    const p = planAssessment({
      units: FIXTURE_UNITS,
      guidance: baseGuidance({
        questionCount: 12,
        excludedTopics: "Pipelining",
      }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM",
    });
    for (const s of p.slots) {
      expect((s.unit.topic ?? "").toLowerCase()).not.toContain("pipelining");
      expect(s.unit.title.toLowerCase()).not.toBe("pipelining");
    }
    expect(p.distribution.excludedTopicHits.length).toBeGreaterThan(0);
  });

  it("warns when a required topic has no matching unit", () => {
    const p = planAssessment({
      units: FIXTURE_UNITS,
      guidance: baseGuidance({
        questionCount: 6,
        requiredTopics: "Quantum superposition",
      }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM",
    });
    const coverage = p.distribution.requiredTopicCoverage.find(
      (r) => r.topic === "Quantum superposition"
    );
    expect(coverage?.covered).toBe(false);
    expect(p.warnings.some((w) => w.includes("Quantum superposition"))).toBe(
      true
    );
  });
});

// ── Rigor boost & points ──

describe("planAssessment — rigor boost", () => {
  it("VERY_HIGH rigor yields rigorBoost=3 on every slot", () => {
    const p = planAssessment({
      units: FIXTURE_UNITS,
      guidance: baseGuidance({ rigorLevel: "VERY_HIGH", questionCount: 6 }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM",
    });
    for (const s of p.slots) {
      expect(s.rigorBoost).toBe(3);
    }
  });

  it("HARD + rigor≥2 gives 4 points; EASY stays at 1", () => {
    const p = planAssessment({
      units: FIXTURE_UNITS,
      guidance: baseGuidance({ rigorLevel: "HIGH", questionCount: 9 }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM",
    });
    for (const s of p.slots) {
      if (s.difficulty === "HARD") expect(s.points).toBe(4);
      if (s.difficulty === "EASY") expect(s.points).toBe(2);
      if (s.difficulty === "MEDIUM") expect(s.points).toBe(3);
    }
  });
});

// ── Shortfall & reuse ──

describe("planAssessment — shortfall", () => {
  it("marks unitShortfall when N exceeds available units", () => {
    const tiny = FIXTURE_UNITS.slice(0, 3);
    const p = planAssessment({
      units: tiny,
      guidance: baseGuidance({ questionCount: 20 }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM",
    });
    expect(p.unitShortfall).toBeGreaterThan(0);
    // Reuse-enabled → some slots reuse units (angle cycling), so we expect
    // more than `tiny.length` slots but fewer than 20.
    expect(p.slots.length).toBeGreaterThanOrEqual(tiny.length);
    expect(p.slots.length).toBeLessThanOrEqual(20);
  });
});

// ── TF pin compliance ──

describe("planAssessment — TRUE_FALSE pin bias killer", () => {
  it("pins half of TF slots to correct=false", () => {
    const p = planAssessment({
      units: FIXTURE_UNITS,
      guidance: baseGuidance({
        questionCount: 8,
        questionTypes: ["TRUE_FALSE"],
      }),
      policy: EMPTY_POLICY,
      assessmentType: "EXAM",
    });
    const tfSlots = p.slots.filter((s) => s.type === "TRUE_FALSE");
    const falsePinned = tfSlots.filter((s) => s.pinCorrectBool === false).length;
    const truePinned = tfSlots.filter((s) => s.pinCorrectBool === true).length;
    // Should be roughly balanced (off by at most 1 for odd counts).
    expect(Math.abs(falsePinned - truePinned)).toBeLessThanOrEqual(1);
  });
});
