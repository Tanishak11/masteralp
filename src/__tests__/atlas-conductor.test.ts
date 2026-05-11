import { describe, expect, it } from "vitest";
import {
  atlasConductorAgent,
  atlasConductorInputSchema,
  atlasConductorOutputSchema,
  type AtlasConductorOutput,
} from "@/lib/agents/definitions/atlas-conductor";
import {
  findBannedTokenLeak,
} from "@/lib/agents/council/session";

/**
 * Atlas Conductor — V1 fixture-based tests.
 *
 * The Conductor itself is a model call we don't run in unit tests. What
 * we DO test:
 *   1. The agent definition stays correctly shaped.
 *   2. The output schema accepts the V1 contract and rejects malformed
 *      shapes.
 *   3. The student-facing field paths (used by the lint check) actually
 *      catch the banned tokens we promised to catch.
 *   4. The banned-token regex is word-boundaried (so "tactical" doesn't
 *      hit "tactician").
 */

describe("atlasConductorAgent definition", () => {
  it("uses the canonical agent id 'atlas-conductor'", () => {
    expect(atlasConductorAgent.id).toBe("atlas-conductor");
  });

  it("is a pure synthesizer: no tools, single turn, small token budget", () => {
    expect(atlasConductorAgent.toolNames).toEqual([]);
    expect(atlasConductorAgent.maxTurns).toBe(1);
    expect(atlasConductorAgent.maxTokens).toBeLessThanOrEqual(1000);
  });

  it("does not write memory in V1", () => {
    expect(atlasConductorAgent.memoryWriteTypes).toEqual([]);
  });

  it("reads only GOAL + PREFERENCE memory (for tone tuning)", () => {
    expect(atlasConductorAgent.memoryReadTypes).toEqual(["GOAL", "PREFERENCE"]);
  });

  it("system prompt forbids agent-name leakage in student-facing fields", () => {
    expect(atlasConductorAgent.systemPrompt).toMatch(/never use the words/i);
    expect(atlasConductorAgent.systemPrompt).toMatch(/Diagnostician/);
    expect(atlasConductorAgent.systemPrompt).toMatch(/Tactician/);
  });

  it("system prompt forbids fabricating contributions", () => {
    expect(atlasConductorAgent.systemPrompt).toMatch(/never invent contributions/i);
  });

  it("instructs the agent to write a shorter explanation when only Tactician contributed", () => {
    expect(atlasConductorAgent.systemPrompt).toMatch(/only Tactician contributed/i);
  });
});

describe("atlasConductorInputSchema", () => {
  it("accepts a minimal V1 input (Tactician only)", () => {
    const input = {
      studentId: "student-1",
      courseId: "course-1",
      capstoneEvent: null,
      tacticianPick: {
        title: "Repair loop tracing",
        summary: "Recent loop questions show a pattern of confusion.",
        estimatedMinutes: 12,
        conceptName: "loops",
        confidencePct: 75,
      },
      contributions: [
        {
          agentId: "tactician" as const,
          agentDisplayName: "Tactician",
          brief: "Picked loop-tracing repair (~12min, conf 75%)",
          confidence: 0.75,
        },
      ],
    };
    const parsed = atlasConductorInputSchema.safeParse(input);
    expect(parsed.success).toBe(true);
  });

  it("rejects empty contributions array", () => {
    const input = {
      studentId: "student-1",
      courseId: "course-1",
      capstoneEvent: null,
      tacticianPick: {
        title: "x",
        summary: "y",
        estimatedMinutes: 10,
        conceptName: null,
        confidencePct: 50,
      },
      contributions: [],
    };
    const parsed = atlasConductorInputSchema.safeParse(input);
    expect(parsed.success).toBe(false);
  });

  it("rejects an agentId not in the V1 enum", () => {
    const input = {
      studentId: "student-1",
      courseId: "course-1",
      capstoneEvent: null,
      tacticianPick: {
        title: "x",
        summary: "y",
        estimatedMinutes: 10,
        conceptName: null,
        confidencePct: 50,
      },
      contributions: [
        {
          agentId: "fabricated-spy-agent",
          agentDisplayName: "Fake",
          brief: "I am not a real agent",
          confidence: 0.9,
        },
      ],
    };
    const parsed = atlasConductorInputSchema.safeParse(input);
    expect(parsed.success).toBe(false);
  });

  // V3 — strategistPlanDigest is the structured 3–5 day skeleton the
  // Conductor mirrors into studyPlan.days. Optional, defaults to null.
  it("accepts a V3 input with a 5-day strategistPlanDigest", () => {
    const input = {
      studentId: "student-1",
      courseId: "course-1",
      capstoneEvent: "Midterm 2 — Friday",
      tacticianPick: {
        title: "Repair loop tracing",
        summary: "Recent loop attempts show a stuck pattern.",
        estimatedMinutes: 25,
        conceptName: "Loops",
        confidencePct: 78,
      },
      strategistPlanDigest: {
        capstoneEvent: "Midterm 2 — Friday",
        days: [
          {
            dayLabel: "Today",
            dateIso: "2026-05-10",
            focus: "Repair loop tracing",
            estimatedMinutes: 25,
            rationale: "Recent loops show a stuck pattern.",
          },
          {
            dayLabel: "Tomorrow",
            dateIso: "2026-05-11",
            focus: "Recursion",
            estimatedMinutes: 40,
            rationale: "Builds on today's loop repair.",
          },
          {
            dayLabel: "Day 3",
            dateIso: "2026-05-12",
            focus: "List comprehensions",
            estimatedMinutes: 35,
            rationale: "Heavily weighted on the midterm.",
          },
          {
            dayLabel: "Day 4",
            dateIso: "2026-05-13",
            focus: "Mock review",
            estimatedMinutes: 30,
            rationale: "Timed practice the day before exam.",
          },
          {
            dayLabel: "Day 5",
            dateIso: "2026-05-14",
            focus: "Calm warm-up",
            estimatedMinutes: 15,
            rationale: "Day of: light retrieval only.",
          },
        ],
      },
      contributions: [
        {
          agentId: "tactician" as const,
          agentDisplayName: "Tactician",
          brief: "Picked loop-tracing repair",
          confidence: 0.78,
        },
        {
          agentId: "strategist" as const,
          agentDisplayName: "Strategist",
          brief: "Behind for Midterm 2: 20pt gap on loops.",
          confidence: 0.8,
        },
      ],
    };
    const parsed = atlasConductorInputSchema.safeParse(input);
    expect(parsed.success).toBe(true);
  });

  it("accepts a V3 input with strategistPlanDigest = null (V2 fallback shape)", () => {
    const input = {
      studentId: "student-1",
      courseId: "course-1",
      capstoneEvent: null,
      tacticianPick: {
        title: "Repair loop tracing",
        summary: "Recent loop attempts show a stuck pattern.",
        estimatedMinutes: 25,
        conceptName: "Loops",
        confidencePct: 78,
      },
      strategistPlanDigest: null,
      contributions: [
        {
          agentId: "tactician" as const,
          agentDisplayName: "Tactician",
          brief: "Picked loop-tracing repair",
          confidence: 0.78,
        },
      ],
    };
    const parsed = atlasConductorInputSchema.safeParse(input);
    expect(parsed.success).toBe(true);
  });

  it("rejects a strategistPlanDigest with fewer than 3 days", () => {
    const input = {
      studentId: "student-1",
      courseId: "course-1",
      capstoneEvent: null,
      tacticianPick: {
        title: "x",
        summary: "y",
        estimatedMinutes: 10,
        conceptName: null,
        confidencePct: 50,
      },
      strategistPlanDigest: {
        capstoneEvent: null,
        days: [
          {
            dayLabel: "Today",
            dateIso: "2026-05-10",
            focus: "x",
            estimatedMinutes: 20,
            rationale: "y",
          },
          {
            dayLabel: "Tomorrow",
            dateIso: "2026-05-11",
            focus: "x",
            estimatedMinutes: 20,
            rationale: "y",
          },
        ],
      },
      contributions: [
        {
          agentId: "tactician" as const,
          agentDisplayName: "Tactician",
          brief: "x",
          confidence: 0.5,
        },
      ],
    };
    const parsed = atlasConductorInputSchema.safeParse(input);
    expect(parsed.success).toBe(false);
  });
});

describe("atlasConductorOutputSchema", () => {
  it("accepts a V1 output with no insights and no attributions", () => {
    const out = {
      nextBestAction: {
        title: "Lock in the chain rule",
        body: "Recent attempts show a stuck pattern. 12-minute repair gets you unblocked.",
        estimatedMinutes: 12,
        successCriteria: "Get 4/5 with confidence within one level.",
      },
      studyPlan: {
        days: [
          {
            dayLabel: "Today",
            dateIso: "2026-05-09",
            focus: "Repair loop tracing",
            estimatedMinutes: 12,
          },
        ],
        capstoneEvent: null,
      },
      reasoningCard: {
        whyThis: "Atlas picked this because your last few attempts on this stuck.",
        evidenceBullets: ["You missed 3 recent questions on this concept."],
        studentSafeExplanation:
          "Atlas picked this because your recent attempts on this concept all stumbled in the same way.",
      },
      misconceptionInsight: null,
      confidenceInsight: null,
      attributions: [],
    };
    const parsed = atlasConductorOutputSchema.safeParse(out);
    expect(parsed.success).toBe(true);
  });

  it("requires at least one studyPlan day", () => {
    const out = {
      nextBestAction: {
        title: "x",
        body: "y",
        estimatedMinutes: 10,
        successCriteria: "z",
      },
      studyPlan: { days: [], capstoneEvent: null },
      reasoningCard: {
        whyThis: "x",
        evidenceBullets: [],
        studentSafeExplanation: "x",
      },
      misconceptionInsight: null,
      confidenceInsight: null,
    };
    const parsed = atlasConductorOutputSchema.safeParse(out);
    expect(parsed.success).toBe(false);
  });
});

describe("findBannedTokenLeak (post-output lint)", () => {
  function makeOutput(overrides: Partial<AtlasConductorOutput>): AtlasConductorOutput {
    return {
      nextBestAction: {
        title: "Lock in the chain rule",
        body: "Recent attempts show a stuck pattern.",
        estimatedMinutes: 12,
        successCriteria: "Get 4/5.",
      },
      studyPlan: {
        days: [
          {
            dayLabel: "Today",
            dateIso: "2026-05-09",
            focus: "Repair loop tracing",
            estimatedMinutes: 12,
          },
        ],
        capstoneEvent: null,
      },
      reasoningCard: {
        whyThis: "Atlas picked this because your recent attempts stuck.",
        evidenceBullets: ["You missed 3 recent questions on this concept."],
        studentSafeExplanation:
          "Atlas picked this because your recent attempts stumbled in the same way.",
      },
      misconceptionInsight: null,
      confidenceInsight: null,
      attributions: [],
      ...overrides,
    };
  }

  it("returns null on a clean output", () => {
    expect(findBannedTokenLeak(makeOutput({}))).toBeNull();
  });

  it("flags 'Diagnostician' in studentSafeExplanation", () => {
    const out = makeOutput({
      reasoningCard: {
        whyThis: "Atlas picked this.",
        evidenceBullets: ["You missed 3 recent questions."],
        studentSafeExplanation:
          "The Diagnostician detected a misconception in your recent answers.",
      },
    });
    const leak = findBannedTokenLeak(out);
    expect(leak).not.toBeNull();
    expect(leak!.token).toBe("diagnostician");
  });

  it("flags 'Tactician' in an evidence bullet", () => {
    const out = makeOutput({
      reasoningCard: {
        whyThis: "Atlas picked this.",
        evidenceBullets: ["The Tactician chose this concept."],
        studentSafeExplanation: "Atlas picked this because of recent attempts.",
      },
    });
    const leak = findBannedTokenLeak(out);
    expect(leak).not.toBeNull();
    expect(leak!.token).toBe("tactician");
  });

  it("flags 'Coach' in misconceptionInsight", () => {
    const out = makeOutput({
      misconceptionInsight: "Coach noticed you're confusing loop init with update timing.",
    });
    const leak = findBannedTokenLeak(out);
    expect(leak).not.toBeNull();
    expect(leak!.token).toBe("coach");
  });

  it("flags 'Council' in nextBestAction.body (synonym ban)", () => {
    const out = makeOutput({
      nextBestAction: {
        title: "Lock in the chain rule",
        body: "Atlas's council recommends a 12-minute repair drill.",
        estimatedMinutes: 12,
        successCriteria: "Get 4/5.",
      },
    });
    const leak = findBannedTokenLeak(out);
    expect(leak).not.toBeNull();
    expect(leak!.token).toBe("council");
  });

  it("does NOT flag unrelated words containing a substring (word-boundary)", () => {
    // 'tactical' contains 'tactic' but not 'tactician' as a whole word.
    const out = makeOutput({
      nextBestAction: {
        title: "Tactical thinking time",
        body: "Take a calm tactical pass through the worked example.",
        estimatedMinutes: 12,
        successCriteria: "Get 4/5.",
      },
    });
    expect(findBannedTokenLeak(out)).toBeNull();
  });

  it("ignores agent names in the internal `attributions` array (allowed there)", () => {
    const out = makeOutput({
      attributions: [
        { agentId: "tactician", line: "Picked the chain rule rescue", confidence: 0.81 },
        { agentId: "diagnostician", line: "72% on negation pattern", confidence: 0.72 },
      ],
    });
    expect(findBannedTokenLeak(out)).toBeNull();
  });

  // V2 — Curator is the new contributor most likely to leak. The
  // Conductor prompt's V2 directive explicitly avoids the word
  // "Curator" so the model isn't primed to echo it, but the lint
  // check is the safety net.
  it("flags 'Curator' in an evidence bullet (V2 grounding leak)", () => {
    const out = makeOutput({
      reasoningCard: {
        whyThis: "Atlas picked this.",
        evidenceBullets: [
          "Curator pinned Section 4.2 of your textbook.",
        ],
        studentSafeExplanation: "Atlas picked this because of recent attempts.",
      },
    });
    const leak = findBannedTokenLeak(out);
    expect(leak).not.toBeNull();
    expect(leak!.token).toBe("curator");
  });

  it("accepts a clean V2 grounding bullet that names the section, not the agent", () => {
    const out = makeOutput({
      reasoningCard: {
        whyThis: "Atlas picked this.",
        evidenceBullets: [
          "You missed 3 recent loop questions.",
          "Section 4.2 of your textbook covers what tripped you up.",
        ],
        studentSafeExplanation:
          "Atlas picked this because your recent attempts on loops stumbled in the same way; Section 4.2 in your textbook is the cleanest place to repair it.",
      },
    });
    expect(findBannedTokenLeak(out)).toBeNull();
  });
});

describe("Atlas Conductor V2 system prompt safety", () => {
  it("never writes the agent name 'Curator' inside the prompt body (avoids prime-and-echo)", () => {
    // The system prompt SHOWS "Curator" in the BAD-bullet list (so the
    // model knows to avoid it). What it must NOT do is use "Curator"
    // in a directive the model would echo back. We assert the V2
    // grounding directive is phrased without naming the agent.
    const prompt = atlasConductorAgent.systemPrompt;
    expect(prompt).toMatch(/GROUNDED CITATIONS:/);
    // The directive paragraph (between "GROUNDED CITATIONS:" and the
    // next blank line / end of section) must not name the Curator.
    const idx = prompt.indexOf("GROUNDED CITATIONS:");
    const tail = prompt.slice(idx, idx + 600);
    expect(tail.toLowerCase()).not.toMatch(/\bcurator\b/);
  });
});
