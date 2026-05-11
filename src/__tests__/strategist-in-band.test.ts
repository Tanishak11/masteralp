import { describe, expect, it } from "vitest";
import {
  strategistInBandAgent,
  strategistInBandInputSchema,
  strategistInBandOutputSchema,
} from "@/lib/agents/definitions/council/strategist-in-band";

/**
 * Strategist (in-band) — V3.1 schema + agent definition tests.
 *
 * We don't run the model here. What we DO test:
 *   1. The agent definition keeps its hot-path knobs (low maxTurns,
 *      low maxTokens, just two tools).
 *   2. The input schema accepts the in-band shape and rejects missing
 *      `tacticianAction` (the field is REQUIRED in this variant —
 *      that's the whole point of having a separate agent).
 *   3. The output schema accepts a 2-entry nextConcepts + empty
 *      riskFlags (the minimum viable success shape).
 *   4. The output schema rejects empty `nextConcepts[0]` objects (the
 *      exact failure shape V3.0 production logged from the full
 *      Strategist's nested weekPlan — proves the lean schema doesn't
 *      hit the same trap).
 *   5. The output schema rejects fewer than 2 nextConcepts (the floor
 *      that guarantees the digest has at least 2 days beyond Day 1).
 */

describe("strategistInBandAgent definition", () => {
  it("uses the canonical agent id 'strategist-in-band'", () => {
    expect(strategistInBandAgent.id).toBe("strategist-in-band");
  });

  it("is hot-tier with tight token + turn budget", () => {
    expect(strategistInBandAgent.costTier).toBe("hot");
    expect(strategistInBandAgent.maxTokens).toBeLessThanOrEqual(800);
    expect(strategistInBandAgent.maxTurns).toBeLessThanOrEqual(2);
  });

  it("uses only the two tools the lookahead actually needs", () => {
    expect(strategistInBandAgent.toolNames).toEqual([
      "get_mastery_snapshot",
      "get_concept_graph",
    ]);
  });

  it("reads GOAL + PREFERENCE memory only (no FACT — saves tokens)", () => {
    expect(strategistInBandAgent.memoryReadTypes).toEqual([
      "GOAL",
      "PREFERENCE",
    ]);
    expect(strategistInBandAgent.memoryWriteTypes).toEqual([]);
  });

  it("system prompt forbids repeating Tactician's concept on Day 2..N", () => {
    expect(strategistInBandAgent.systemPrompt).toMatch(/must NOT repeat/i);
  });
});

describe("strategistInBandInputSchema", () => {
  it("accepts a minimal valid input", () => {
    const parsed = strategistInBandInputSchema.safeParse({
      studentId: "s1",
      courseId: "c1",
      today: "2026-05-12",
      tacticianAction: {
        conceptId: "concept-loops",
        title: "Repair loop tracing",
        summary: "Recent loop attempts show a stuck pattern.",
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("requires tacticianAction (the in-band caller always has one)", () => {
    const parsed = strategistInBandInputSchema.safeParse({
      studentId: "s1",
      courseId: "c1",
      today: "2026-05-12",
    });
    expect(parsed.success).toBe(false);
  });

  it("accepts examHorizon entries and caps at 20", () => {
    const parsed = strategistInBandInputSchema.safeParse({
      studentId: "s1",
      courseId: "c1",
      today: "2026-05-12",
      examHorizon: Array.from({ length: 21 }, (_, i) => ({
        examName: `Exam ${i}`,
        dueDate: "2026-06-01",
        weightPct: 10,
      })),
      tacticianAction: {
        conceptId: "x",
        title: "y",
        summary: "z",
      },
    });
    expect(parsed.success).toBe(false);
  });

  it("allows conceptId to be null (universal-skill picks)", () => {
    const parsed = strategistInBandInputSchema.safeParse({
      studentId: "s1",
      courseId: "c1",
      today: "2026-05-12",
      tacticianAction: {
        conceptId: null,
        title: "Universal skill practice",
        summary: "Cross-concept reasoning warm-up.",
      },
    });
    expect(parsed.success).toBe(true);
  });
});

describe("strategistInBandOutputSchema", () => {
  it("accepts a minimum-viable 2-concept success shape", () => {
    const parsed = strategistInBandOutputSchema.safeParse({
      nextConcepts: [
        {
          conceptId: "concept-recursion",
          estimatedMinutes: 30,
          rationale: "Builds on today's loop repair.",
        },
        {
          conceptId: "concept-list-comp",
          estimatedMinutes: 35,
          rationale: "Tested heavily on the midterm.",
        },
      ],
      riskFlags: [],
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects fewer than 2 nextConcepts (digest needs ≥2 for Days 2..N)", () => {
    const parsed = strategistInBandOutputSchema.safeParse({
      nextConcepts: [
        {
          conceptId: "concept-recursion",
          estimatedMinutes: 30,
          rationale: "Only one — not enough.",
        },
      ],
      riskFlags: [],
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects empty nextConcepts[0] objects (the V3.0 truncation pattern)", () => {
    // This is the exact shape V3.0's full strategistAgent emitted in
    // production: chunks: [{}], i.e. an array of empty objects. The
    // lean schema MUST reject this for the same reason.
    const parsed = strategistInBandOutputSchema.safeParse({
      nextConcepts: [{}, {}],
      riskFlags: [],
    });
    expect(parsed.success).toBe(false);
  });

  it("accepts the riskFlags default ([]) when absent", () => {
    const parsed = strategistInBandOutputSchema.safeParse({
      nextConcepts: [
        {
          conceptId: "a",
          estimatedMinutes: 30,
          rationale: "a",
        },
        {
          conceptId: "b",
          estimatedMinutes: 30,
          rationale: "b",
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.riskFlags).toEqual([]);
    }
  });

  it("clamps estimatedMinutes to [15, 60] at schema level", () => {
    const tooLow = strategistInBandOutputSchema.safeParse({
      nextConcepts: [
        { conceptId: "a", estimatedMinutes: 5, rationale: "a" },
        { conceptId: "b", estimatedMinutes: 30, rationale: "b" },
      ],
      riskFlags: [],
    });
    expect(tooLow.success).toBe(false);

    const tooHigh = strategistInBandOutputSchema.safeParse({
      nextConcepts: [
        { conceptId: "a", estimatedMinutes: 90, rationale: "a" },
        { conceptId: "b", estimatedMinutes: 30, rationale: "b" },
      ],
      riskFlags: [],
    });
    expect(tooHigh.success).toBe(false);
  });

  it("caps nextConcepts at 4 entries", () => {
    const parsed = strategistInBandOutputSchema.safeParse({
      nextConcepts: Array.from({ length: 5 }, (_, i) => ({
        conceptId: `c-${i}`,
        estimatedMinutes: 30,
        rationale: `r-${i}`,
      })),
      riskFlags: [],
    });
    expect(parsed.success).toBe(false);
  });

  it("caps riskFlags at 3 entries", () => {
    const parsed = strategistInBandOutputSchema.safeParse({
      nextConcepts: [
        { conceptId: "a", estimatedMinutes: 30, rationale: "a" },
        { conceptId: "b", estimatedMinutes: 30, rationale: "b" },
      ],
      riskFlags: [
        { kind: "behind", conceptId: "a", message: "1" },
        { kind: "drifting", conceptId: "b", message: "2" },
        { kind: "new", conceptId: "c", message: "3" },
        { kind: "overcommitted", conceptId: "d", message: "4" },
      ],
    });
    expect(parsed.success).toBe(false);
  });
});
