import { describe, expect, it } from "vitest";
import {
  buildDiagnosticianBrief,
  buildTacticianBrief,
} from "@/lib/agents/council/session";
import {
  COUNCIL_AGENT_DISPLAY_NAMES,
  STUDENT_FACING_BANNED_TOKENS,
} from "@/lib/agents/council/session-types";
import type { PathPlannerOutput } from "@/lib/agents/definitions/path-planner";
import type { DiagnosticianOutput } from "@/lib/agents/definitions/council/diagnostician";

/**
 * Council session — V1 unit tests.
 *
 * The full `runCouncilSession` orchestrator does I/O (model calls + DB
 * writes) so we don't exercise it end-to-end here. What we DO test:
 *   1. The brief builders are deterministic + cap correctly.
 *   2. The display-name table covers every V1 agent id.
 *   3. The banned-token list covers every agent we want to keep out of
 *      student-facing fields.
 *
 * End-to-end behavior (parallel dispatch, Diagnostician timeout
 * fallback, persistence, attribution-drop) is exercised by the
 * Playwright integration test in /e2e (V1 success criterion).
 */

describe("buildTacticianBrief", () => {
  function makeTacticianOutput(
    overrides: Partial<PathPlannerOutput["bestNextAction"]> = {},
  ): PathPlannerOutput {
    return {
      bestNextAction: {
        kind: "session",
        title: "Repair loop tracing",
        why: {
          summary: "Recent loop questions show a stuck pattern.",
          evidence: {
            fromAssessment: null,
            fromMaterial: null,
            fromMastery: "BKT posterior at 38%, declining for 3 sessions",
            fromDeadline: null,
            fromMemory: null,
            confidencePct: 78,
          },
        },
        topicId: null,
        conceptId: "concept-loops",
        missionId: null,
        estimatedMinutes: 12,
        ...overrides,
      },
      projectedGrade: { score: 82, label: "B-" },
      mountainNodes: [
        {
          id: "concept-loops",
          name: "Loops",
          mastery: 38,
          isToday: true,
          isMastered: false,
          confidencePct: 78,
          gradeImpactPct: 6,
          reasonRecommended: "Stuck for 3 sessions",
          nextBestAction: "study",
        },
      ],
      edges: [],
    };
  }

  it("produces a brief with action title, time, and the strongest evidence line", () => {
    const out = makeTacticianOutput();
    const { brief, confidence } = buildTacticianBrief(out);
    expect(brief).toContain("Repair loop tracing");
    expect(brief).toContain("12min");
    expect(brief).toContain("78%");
    expect(brief).toContain("BKT posterior");
    expect(confidence).toBeCloseTo(0.78, 2);
  });

  it("falls back to the why summary when no evidence line is set", () => {
    const out = makeTacticianOutput({
      why: {
        summary: "Best moment to revisit this concept.",
        evidence: {
          fromAssessment: null,
          fromMaterial: null,
          fromMastery: null,
          fromDeadline: null,
          fromMemory: null,
          confidencePct: 50,
        },
      },
    });
    const { brief, confidence } = buildTacticianBrief(out);
    expect(brief).toContain("Best moment to revisit");
    expect(confidence).toBe(0.5);
  });

  it("caps brief length at 200 chars", () => {
    const longTitle = "A".repeat(120);
    const longEvidence = "B".repeat(400);
    const out = makeTacticianOutput({
      title: longTitle,
      why: {
        summary: "ignored",
        evidence: {
          fromAssessment: null,
          fromMaterial: null,
          fromMastery: longEvidence,
          fromDeadline: null,
          fromMemory: null,
          confidencePct: 90,
        },
      },
    });
    const { brief } = buildTacticianBrief(out);
    expect(brief.length).toBeLessThanOrEqual(200);
  });
});

describe("buildDiagnosticianBrief", () => {
  function makeDiagOutput(
    overrides: Partial<DiagnosticianOutput> = {},
  ): DiagnosticianOutput {
    return {
      posteriorOverMisconceptions: [],
      unknownBucketProb: 0,
      prereqGap: null,
      evidenceCitations: [],
      recommendedAction: "rescue",
      rationale: "",
      ...overrides,
    };
  }

  it("surfaces the top misconception when probability >= 0.4", () => {
    const out = makeDiagOutput({
      posteriorOverMisconceptions: [
        {
          misconceptionId: "m1",
          label: "Confuses loop init with update timing",
          probability: 0.72,
        },
      ],
    });
    const { brief, confidence } = buildDiagnosticianBrief(out);
    expect(brief).toContain("Confuses loop init");
    expect(brief).toContain("0.72");
    expect(confidence).toBeCloseTo(0.72, 2);
  });

  it("falls back to prereqGap when no high-prob misconception", () => {
    const out = makeDiagOutput({
      posteriorOverMisconceptions: [
        {
          misconceptionId: "m1",
          label: "weak signal",
          probability: 0.2,
        },
      ],
      prereqGap: { conceptId: "boolean-eval", confidence: 0.65 },
    });
    const { brief, confidence } = buildDiagnosticianBrief(out);
    expect(brief).toContain("Prereq gap");
    expect(brief).toContain("boolean-eval");
    expect(confidence).toBeCloseTo(0.65, 2);
  });

  it("falls back to rationale when no posterior or prereq gap", () => {
    const out = makeDiagOutput({
      rationale: "Pattern looks like a careless slip more than a misconception.",
    });
    const { brief, confidence } = buildDiagnosticianBrief(out);
    expect(brief).toContain("careless slip");
    expect(confidence).toBe(0.4);
  });

  it("produces a calm fallback when the agent emits nothing useful", () => {
    const out = makeDiagOutput({});
    const { brief, confidence } = buildDiagnosticianBrief(out);
    expect(brief.length).toBeGreaterThan(0);
    expect(brief).not.toContain("Tactician");
    expect(brief).not.toContain("Diagnostician");
    expect(confidence).toBe(0.3);
  });
});

describe("COUNCIL_AGENT_DISPLAY_NAMES", () => {
  it("has an entry for every V1 + reserved-V2 agent id", () => {
    expect(COUNCIL_AGENT_DISPLAY_NAMES.tactician).toBe("Tactician");
    expect(COUNCIL_AGENT_DISPLAY_NAMES.diagnostician).toBe("Diagnostician");
    expect(COUNCIL_AGENT_DISPLAY_NAMES.curator).toBe("Curator");
    expect(COUNCIL_AGENT_DISPLAY_NAMES.strategist).toBe("Strategist");
    expect(COUNCIL_AGENT_DISPLAY_NAMES.coach).toBe("Coach");
    expect(COUNCIL_AGENT_DISPLAY_NAMES.verifier).toBe("Verifier");
    expect(COUNCIL_AGENT_DISPLAY_NAMES.pedagogue).toBe("Pedagogue");
  });
});

describe("STUDENT_FACING_BANNED_TOKENS", () => {
  it("covers every agent id we want to keep out of student-facing fields", () => {
    for (const id of [
      "diagnostician",
      "tactician",
      "curator",
      "strategist",
      "coach",
      "verifier",
      "pedagogue",
    ]) {
      expect(STUDENT_FACING_BANNED_TOKENS).toContain(id);
    }
  });

  it("also bans council/synthesizer/conductor synonyms", () => {
    expect(STUDENT_FACING_BANNED_TOKENS).toContain("council");
    expect(STUDENT_FACING_BANNED_TOKENS).toContain("synthesizer");
    expect(STUDENT_FACING_BANNED_TOKENS).toContain("conductor");
  });
});
