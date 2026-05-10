import { describe, expect, it } from "vitest";
import { buildReasoningChain } from "@/lib/services/reasoning-chain";
import { STUDENT_FACING_BANNED_TOKENS } from "@/lib/agents/council/session-types";
import type { HeroAction } from "@/lib/types/path";
import type { WorkingMemoryDigest } from "@/lib/services/working-memory-builder";

/**
 * V2.1 — synthetic ReasoningChain is the COLD-START fallback (no
 * persisted StudyPlanRecommendation exists yet for this student/course).
 * It must NEVER surface agent names — the V1 leak that this hotfix
 * closes. Category labels (Mastery, Pattern, Material, Tone, Coming up,
 * Cohort) are the only labels students see; agent IDs survive on each
 * row's `agentId` field for nerd-mode (raw trace JSON) but are never
 * rendered as student-visible text.
 */

const HERO_WITH_CONCEPT: HeroAction = {
  id: "h1",
  kind: "session",
  conceptId: "concept-loops",
  conceptName: "Loops",
  topicName: "Iteration",
  estimatedMinutes: 12,
  questionCount: 5,
  actionText: "Repair loop tracing",
  bodyText: "Loops are a stuck pattern.",
  copyMode: "neutral",
  confidence: 0.78,
  startCtaLabel: "Start",
  stages: [],
  endpointText: "",
};

function makeDigest(
  overrides: Partial<WorkingMemoryDigest> = {},
): WorkingMemoryDigest {
  const base: WorkingMemoryDigest = {
    recentAccuracy: 0.5,
    recentResponseCount: 10,
    consecutiveCorrect: 0,
    consecutiveWrong: 2,
    lastSessionAt: null,
    lastAnswerAt: null,
    touchedConceptIds: [],
    recentSessions: [],
    conceptTrajectories: {
      "concept-loops": {
        currentMastery: 0.38,
        confidence: 0.78,
        trend: "declining",
      } as never,
    },
    recentMisconceptions: [],
    coachLastTone: null,
    coachLastDensityHint: null,
    nextExam: null,
    cohortSignal: null,
    linkedMaterials: {},
    calibrationDelta: null,
    bestHourOfDayUTC: null,
    bestDayOfWeek: null,
    focusScore: null,
    fatigueLevel: null,
    speedPercentile: null,
  };
  return { ...base, ...overrides };
}

function bannedTokenLeak(text: string): string | null {
  for (const tok of STUDENT_FACING_BANNED_TOKENS) {
    if (new RegExp(`\\b${tok}\\b`, "i").test(text)) return tok;
  }
  return null;
}

describe("buildReasoningChain — V2.1 student-safe labels", () => {
  it("summary opens with 'Atlas picked' (never 'Tactician')", () => {
    const chain = buildReasoningChain({
      chosen: HERO_WITH_CONCEPT,
      traces: [],
      workingMemory: makeDigest(),
    });
    expect(chain.summary).toMatch(/^Atlas picked\b/);
    expect(chain.summary.toLowerCase()).not.toContain("tactician");
  });

  it("mastery row uses 'Mastery' label, not 'Diagnostician'", () => {
    const chain = buildReasoningChain({
      chosen: HERO_WITH_CONCEPT,
      traces: [],
      workingMemory: makeDigest(),
    });
    const mastery = chain.rows.find((r) => r.signal.includes("BKT"));
    expect(mastery).toBeDefined();
    expect(mastery!.agentDisplayName).toBe("Mastery");
  });

  it("pattern row uses 'Pattern' label when a misconception is detected", () => {
    const chain = buildReasoningChain({
      chosen: HERO_WITH_CONCEPT,
      traces: [],
      workingMemory: makeDigest({
        recentMisconceptions: [
          {
            shortText: "Confuses loop init with update timing",
            conceptId: "concept-loops",
            confidence: 0.72,
            detectedAt: new Date().toISOString(),
          },
        ],
      }),
    });
    const row = chain.rows.find((r) =>
      r.signal.includes("Confuses loop init"),
    );
    expect(row).toBeDefined();
    expect(row!.agentDisplayName).toBe("Pattern");
  });

  it("material row uses 'Material' label, not 'Curator'", () => {
    const chain = buildReasoningChain({
      chosen: HERO_WITH_CONCEPT,
      traces: [],
      workingMemory: makeDigest({
        linkedMaterials: {
          "concept-loops": [
            {
              title: "Intro to Loops",
              kindLabel: "lecture slides",
            } as never,
          ],
        },
      }),
    });
    const row = chain.rows.find((r) => r.signal.includes("Intro to Loops"));
    expect(row).toBeDefined();
    expect(row!.agentDisplayName).toBe("Material");
  });

  it("tone row uses 'Tone' label, not 'Coach'", () => {
    const chain = buildReasoningChain({
      chosen: HERO_WITH_CONCEPT,
      traces: [],
      workingMemory: makeDigest({ coachLastTone: "warm" }),
    });
    const row = chain.rows.find((r) => r.signal.includes("Tone:"));
    expect(row).toBeDefined();
    expect(row!.agentDisplayName).toBe("Tone");
  });

  it("deadline row uses 'Coming up' label, not 'Strategist'", () => {
    const chain = buildReasoningChain({
      chosen: HERO_WITH_CONCEPT,
      traces: [],
      workingMemory: makeDigest({
        nextExam: {
          title: "Final Exam",
          isoDate: new Date(Date.now() + 10 * 86400_000).toISOString(),
          daysUntil: 10,
          weight: 0.15,
        },
      }),
    });
    const row = chain.rows.find((r) => r.signal.includes("Final Exam"));
    expect(row).toBeDefined();
    expect(row!.agentDisplayName).toBe("Coming up");
  });

  it("cohort row uses 'Cohort' label, not 'Class Strategist'", () => {
    const chain = buildReasoningChain({
      chosen: HERO_WITH_CONCEPT,
      traces: [],
      workingMemory: makeDigest({
        cohortSignal: {
          headline: "75% of your class struggled here",
          source: "cohort.signals",
        } as never,
      }),
    });
    const row = chain.rows.find((r) => r.signal.includes("75%"));
    expect(row).toBeDefined();
    expect(row!.agentDisplayName).toBe("Cohort");
  });

  it("never includes a Verifier 'Approved' row, even when a verifier trace is present", () => {
    const chain = buildReasoningChain({
      chosen: HERO_WITH_CONCEPT,
      traces: [
        {
          agentId: "verifier",
          startedAt: new Date(Date.now() - 1000).toISOString(),
          completedAt: new Date().toISOString(),
        } as never,
      ],
      workingMemory: makeDigest(),
    });
    const verifierRow = chain.rows.find(
      (r) => r.agentId === "verifier" || /verif/i.test(r.signal),
    );
    expect(verifierRow).toBeUndefined();
  });

  it("zero banned tokens across summary + every row, with all signals populated", () => {
    const chain = buildReasoningChain({
      chosen: HERO_WITH_CONCEPT,
      traces: [
        {
          agentId: "verifier",
          startedAt: new Date(Date.now() - 1000).toISOString(),
          completedAt: new Date().toISOString(),
        } as never,
      ],
      workingMemory: makeDigest({
        recentMisconceptions: [
          {
            shortText: "Confuses loop init with update timing",
            conceptId: "concept-loops",
            confidence: 0.72,
            detectedAt: new Date().toISOString(),
          },
        ],
        linkedMaterials: {
          "concept-loops": [
            {
              title: "Intro to Loops",
              kindLabel: "lecture slides",
            } as never,
          ],
        },
        coachLastTone: "warm",
        nextExam: {
          title: "Final Exam",
          isoDate: new Date(Date.now() + 10 * 86400_000).toISOString(),
          daysUntil: 10,
          weight: 0.15,
        },
        cohortSignal: {
          headline: "75% of your class struggled here",
          source: "cohort.signals",
        } as never,
      }),
    });

    // Sweep: assemble every student-visible string and check for any
    // banned token appearing as a whole word.
    const studentText = [
      chain.summary,
      ...chain.rows.flatMap((r) => [
        r.agentDisplayName,
        r.signal,
        r.source ?? "",
      ]),
    ].join(" | ");
    const leak = bannedTokenLeak(studentText);
    expect(
      leak,
      `student-facing chain text must not contain banned token "${leak}". sample: ${studentText.slice(0, 240)}`,
    ).toBeNull();
  });
});
