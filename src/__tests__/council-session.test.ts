import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// V2 — `validateAndShapeResources` queries db.materialChunk.findMany.
// Mocking the db module here doesn't disturb the V1 pure-function tests
// below (buildTacticianBrief / buildDiagnosticianBrief don't touch the
// db); they continue to pass.
vi.mock("@/lib/db", () => ({
  db: {
    materialChunk: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { db } from "@/lib/db";
import {
  buildCuratorBrief,
  buildCuratorIntentHint,
  buildDiagnosticianBrief,
  buildStrategistBrief,
  buildStrategistCandidates,
  buildStrategistPlanDigest,
  buildTacticianBrief,
  validateAndShapeResources,
} from "@/lib/agents/council/session";
import {
  COUNCIL_AGENT_DISPLAY_NAMES,
  STUDENT_FACING_BANNED_TOKENS,
} from "@/lib/agents/council/session-types";
import type { PathPlannerOutput } from "@/lib/agents/definitions/path-planner";
import type { DiagnosticianOutput } from "@/lib/agents/definitions/council/diagnostician";
import type { CuratorOutput } from "@/lib/agents/definitions/council/curator";
import type { StrategistInBandOutput } from "@/lib/agents/definitions/council/strategist-in-band";
import type { ResourceRef } from "@/lib/types/path";

const chunkFindMany = db.materialChunk.findMany as unknown as ReturnType<
  typeof vi.fn
>;

beforeEach(() => {
  chunkFindMany.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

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

// ─── V2 — Curator brief + chunk validator ─────────────────────────

describe("buildCuratorIntentHint", () => {
  function makeTacticianOutputForHint(
    title: string,
    summary: string,
  ): PathPlannerOutput {
    return {
      bestNextAction: {
        kind: "session",
        title,
        why: {
          summary,
          evidence: {
            fromAssessment: null,
            fromMaterial: null,
            fromMastery: null,
            fromDeadline: null,
            fromMemory: null,
            confidencePct: 60,
          },
        },
        topicId: null,
        conceptId: "concept-1",
        missionId: null,
        estimatedMinutes: 15,
      },
      projectedGrade: { score: 80, label: "B-" },
      mountainNodes: [],
      edges: [],
    };
  }

  it("weaves the title + why summary into the hint", () => {
    const hint = buildCuratorIntentHint(
      makeTacticianOutputForHint(
        "Repair loop tracing",
        "Recent attempts on loop tracing show a stuck pattern.",
      ),
    );
    expect(hint).toContain("Repair loop tracing");
    expect(hint).toContain("stuck pattern");
  });

  it("caps the hint at 280 chars", () => {
    const hint = buildCuratorIntentHint(
      makeTacticianOutputForHint("X".repeat(300), "Y".repeat(400)),
    );
    expect(hint.length).toBeLessThanOrEqual(280);
  });
});

describe("buildCuratorBrief", () => {
  const mkRef = (overrides: Partial<ResourceRef> = {}): ResourceRef => ({
    chunkId: "chunk-1",
    materialTitle: "Intro to Loops",
    sectionTitle: "§4.2",
    pageNumber: 42,
    displayLabel: "Intro to Loops · §4.2",
    relevanceReason: "Covers the chain rule scaffolding",
    ...overrides,
  });

  it("lists each validated section's display label and marks confidence 0.8", () => {
    const { brief, confidence } = buildCuratorBrief([
      mkRef({ chunkId: "c1", displayLabel: "Intro to Loops · §4.2" }),
      mkRef({ chunkId: "c2", displayLabel: "Lecture 7 · slide 12" }),
    ]);
    expect(brief).toContain("Intro to Loops · §4.2");
    expect(brief).toContain("Lecture 7 · slide 12");
    expect(brief).toContain("2 grounded sections");
    expect(confidence).toBeCloseTo(0.8, 2);
  });

  it("returns a calm fallback brief at 0.4 confidence on empty input", () => {
    const { brief, confidence } = buildCuratorBrief([]);
    expect(brief.length).toBeGreaterThan(0);
    expect(confidence).toBeCloseTo(0.4, 2);
  });

  it("caps brief length at 200 chars even when many materials are pinned", () => {
    const refs = Array.from({ length: 6 }, (_, i) =>
      mkRef({
        chunkId: `c${i}`,
        displayLabel: `Long Material Title ${i} · Section ${i}.${i}.${i}`,
      }),
    );
    const { brief } = buildCuratorBrief(refs);
    expect(brief.length).toBeLessThanOrEqual(200);
  });

  it("never references the agent name in the brief copy", () => {
    const { brief } = buildCuratorBrief([mkRef()]);
    // The brief is internal (Conductor reads it) but we still keep it
    // free of agent-name vocabulary in case it ever surfaces in /ops.
    expect(brief.toLowerCase()).not.toContain("curator");
  });
});

describe("validateAndShapeResources", () => {
  const COURSE_ID = "course-target";

  function makeMaterials(
    items: Array<{ chunkId: string; sectionTitle?: string | null }>,
  ): CuratorOutput["materials"] {
    return items.map((it) => ({
      chunkId: it.chunkId,
      materialTitle: "Curator-claimed Title",
      sectionTitle: it.sectionTitle ?? null,
      snippet: "snippet",
      relevanceReason: "covers the concept",
    }));
  }

  it("returns an empty array when materials list is empty", async () => {
    const out = await validateAndShapeResources([], COURSE_ID);
    expect(out).toEqual([]);
    expect(chunkFindMany).not.toHaveBeenCalled();
  });

  it("returns an empty array when courseId is empty", async () => {
    const out = await validateAndShapeResources(
      makeMaterials([{ chunkId: "c1" }]),
      "",
    );
    expect(out).toEqual([]);
    expect(chunkFindMany).not.toHaveBeenCalled();
  });

  it("queries chunks scoped to course + studentUse + READY status", async () => {
    chunkFindMany.mockResolvedValueOnce([]);
    await validateAndShapeResources(
      makeMaterials([{ chunkId: "c1" }, { chunkId: "c2" }]),
      COURSE_ID,
    );
    expect(chunkFindMany).toHaveBeenCalledTimes(1);
    const args = chunkFindMany.mock.calls[0]![0];
    expect(args.where.id.in).toEqual(["c1", "c2"]);
    expect(args.where.material.courseId).toBe(COURSE_ID);
    expect(args.where.material.studentUse).toBe(true);
    expect(args.where.material.processingStatus).toBe("READY");
  });

  it("drops chunkIds that don't validate, preserves Curator's order on the rest", async () => {
    chunkFindMany.mockResolvedValueOnce([
      {
        id: "c2",
        pageNumber: 10,
        sectionTitle: "DB-Section",
        material: { title: "Real Material" },
      },
    ]);
    const out = await validateAndShapeResources(
      makeMaterials([
        { chunkId: "c1" }, // hallucinated → dropped
        { chunkId: "c2" }, // valid → kept
        { chunkId: "c3" }, // wrong-course → dropped
      ]),
      COURSE_ID,
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.chunkId).toBe("c2");
    expect(out[0]!.materialTitle).toBe("Real Material");
  });

  it("caps output at 3 even when the curator returned 6 valid chunks", async () => {
    chunkFindMany.mockResolvedValueOnce(
      Array.from({ length: 6 }, (_, i) => ({
        id: `c${i + 1}`,
        pageNumber: i + 1,
        sectionTitle: `Sec ${i + 1}`,
        material: { title: `Material ${i + 1}` },
      })),
    );
    const out = await validateAndShapeResources(
      makeMaterials(
        Array.from({ length: 6 }, (_, i) => ({ chunkId: `c${i + 1}` })),
      ),
      COURSE_ID,
    );
    expect(out).toHaveLength(3);
    expect(out.map((r) => r.chunkId)).toEqual(["c1", "c2", "c3"]);
  });

  it("builds displayLabel as 'Material · Section' when section exists, falls back to material alone", async () => {
    chunkFindMany.mockResolvedValueOnce([
      {
        id: "c1",
        pageNumber: 1,
        sectionTitle: "§4.2",
        material: { title: "Loops" },
      },
      {
        id: "c2",
        pageNumber: 2,
        sectionTitle: null,
        material: { title: "Solo Material" },
      },
    ]);
    const out = await validateAndShapeResources(
      makeMaterials([{ chunkId: "c1" }, { chunkId: "c2" }]),
      COURSE_ID,
    );
    expect(out[0]!.displayLabel).toBe("Loops · §4.2");
    expect(out[1]!.displayLabel).toBe("Solo Material");
  });

  it("dedupes duplicate candidate chunkIds before querying", async () => {
    chunkFindMany.mockResolvedValueOnce([
      {
        id: "c1",
        pageNumber: 1,
        sectionTitle: "§1",
        material: { title: "M" },
      },
    ]);
    await validateAndShapeResources(
      makeMaterials([{ chunkId: "c1" }, { chunkId: "c1" }]),
      COURSE_ID,
    );
    expect(chunkFindMany).toHaveBeenCalledTimes(1);
    const args = chunkFindMany.mock.calls[0]![0];
    expect(args.where.id.in).toEqual(["c1"]);
  });

  it("truncates relevanceReason to ≤280 chars", async () => {
    chunkFindMany.mockResolvedValueOnce([
      {
        id: "c1",
        pageNumber: 1,
        sectionTitle: "§1",
        material: { title: "M" },
      },
    ]);
    const longReason = "x".repeat(400);
    const materials: CuratorOutput["materials"] = [
      {
        chunkId: "c1",
        materialTitle: "M",
        sectionTitle: "§1",
        snippet: "snippet",
        relevanceReason: longReason,
      },
    ];
    const out = await validateAndShapeResources(materials, COURSE_ID);
    expect(out[0]!.relevanceReason.length).toBeLessThanOrEqual(280);
  });
});

// ─── V3.1 — Strategist (in-band) brief + plan digest ──────────────

describe("buildStrategistBrief", () => {
  function makeStrategistOutput(
    overrides: Partial<StrategistInBandOutput> = {},
  ): StrategistInBandOutput {
    return {
      nextConcepts: [],
      riskFlags: [],
      ...overrides,
    };
  }

  it("surfaces the highest-severity riskFlag tied to the nearest exam at 0.8 confidence", () => {
    const out = makeStrategistOutput({
      riskFlags: [
        {
          kind: "drifting",
          conceptId: "concept-loops",
          message: "Mastery slipping over last 4 attempts.",
        },
        {
          kind: "behind",
          conceptId: "concept-loops",
          message: "20pt gap on loops with exam in 4 days.",
        },
      ],
    });
    const { brief, confidence } = buildStrategistBrief(out, [
      { examName: "Midterm 2", dueDate: "2026-05-14", weightPct: 30 },
    ]);
    expect(brief).toContain("Behind");
    expect(brief).toContain("Midterm 2");
    expect(brief).toContain("20pt gap");
    expect(confidence).toBeCloseTo(0.8, 2);
  });

  it("falls back to the first nextConcept at 0.5 confidence when no riskFlag", () => {
    const out = makeStrategistOutput({
      nextConcepts: [
        {
          conceptId: "concept-loops",
          estimatedMinutes: 40,
          rationale: "Foundation for upcoming list comprehensions.",
        },
      ],
    });
    const { brief, confidence } = buildStrategistBrief(out, []);
    expect(brief).toContain("Coming up");
    expect(brief).toContain("concept-loops");
    expect(brief).toContain("40min");
    expect(confidence).toBeCloseTo(0.5, 2);
  });

  it("returns a calm fallback brief at low confidence when output is empty", () => {
    const { brief, confidence } = buildStrategistBrief(
      makeStrategistOutput({}),
      [],
    );
    expect(brief.length).toBeGreaterThan(0);
    expect(brief.toLowerCase()).not.toContain("strategist");
    expect(confidence).toBe(0.3);
  });

  it("caps brief length at 200 chars", () => {
    const out = makeStrategistOutput({
      riskFlags: [
        {
          kind: "behind",
          conceptId: "concept-loops",
          message: "x".repeat(400),
        },
      ],
    });
    const { brief } = buildStrategistBrief(out, [
      { examName: "y".repeat(400), dueDate: "2026-05-14", weightPct: 30 },
    ]);
    expect(brief.length).toBeLessThanOrEqual(200);
  });
});

describe("buildStrategistPlanDigest", () => {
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
            fromMastery: "BKT posterior at 38%",
            fromDeadline: null,
            fromMemory: null,
            confidencePct: 78,
          },
        },
        topicId: null,
        conceptId: "concept-loops",
        missionId: null,
        estimatedMinutes: 25,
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
        {
          id: "concept-recursion",
          name: "Recursion",
          mastery: 55,
          isToday: false,
          isMastered: false,
          confidencePct: 62,
          gradeImpactPct: 5,
          reasonRecommended: "Builds on loops",
          nextBestAction: "study",
        },
        {
          id: "concept-list-comp",
          name: "List comprehensions",
          mastery: 30,
          isToday: false,
          isMastered: false,
          confidencePct: 50,
          gradeImpactPct: 4,
          reasonRecommended: "Tested on midterm",
          nextBestAction: "study",
        },
      ],
      edges: [],
    };
  }

  function makeStrategistOutput(
    overrides: Partial<StrategistInBandOutput> = {},
  ): StrategistInBandOutput {
    return {
      nextConcepts: [
        {
          conceptId: "concept-loops",
          estimatedMinutes: 30,
          rationale: "Repair the loop misconception.",
        },
        {
          conceptId: "concept-recursion",
          estimatedMinutes: 40,
          rationale: "Builds directly on loops.",
        },
        {
          conceptId: "concept-list-comp",
          estimatedMinutes: 35,
          rationale: "Tested heavily on the midterm.",
        },
      ],
      riskFlags: [],
      ...overrides,
    };
  }

  it("produces 5 days when an exam lies within 5 days", () => {
    const digest = buildStrategistPlanDigest({
      strategistOutput: makeStrategistOutput(),
      examHorizon: [
        { examName: "Midterm 2", dueDate: "2026-05-13", weightPct: 30 },
      ],
      tacticianPick: makeTacticianOutput(),
      capstoneEvent: "Midterm 2 — Friday",
      todayIso: "2026-05-10",
    });
    expect(digest.days).toHaveLength(5);
    expect(digest.days.map((d) => d.dayLabel)).toEqual([
      "Today",
      "Tomorrow",
      "Day 3",
      "Day 4",
      "Day 5",
    ]);
    expect(digest.days.map((d) => d.dateIso)).toEqual([
      "2026-05-10",
      "2026-05-11",
      "2026-05-12",
      "2026-05-13",
      "2026-05-14",
    ]);
    expect(digest.capstoneEvent).toBe("Midterm 2 — Friday");
  });

  it("produces 3 days when no exam horizon exists", () => {
    const digest = buildStrategistPlanDigest({
      strategistOutput: makeStrategistOutput(),
      examHorizon: [],
      tacticianPick: makeTacticianOutput(),
      capstoneEvent: null,
      todayIso: "2026-05-10",
    });
    expect(digest.days).toHaveLength(3);
    expect(digest.capstoneEvent).toBeNull();
  });

  it("Day 1 mirrors Tactician's pick verbatim — title, minutes, summary rationale", () => {
    const digest = buildStrategistPlanDigest({
      strategistOutput: makeStrategistOutput(),
      examHorizon: [],
      tacticianPick: makeTacticianOutput({
        title: "Repair loop tracing",
        estimatedMinutes: 25,
      }),
      capstoneEvent: null,
      todayIso: "2026-05-10",
    });
    expect(digest.days[0]!.focus).toBe("Repair loop tracing");
    expect(digest.days[0]!.estimatedMinutes).toBe(25);
    expect(digest.days[0]!.rationale).toContain("loop questions");
  });

  it("Days 2..N draw from nextConcepts (skipping Tactician's concept) and resolve concept-display-names", () => {
    const digest = buildStrategistPlanDigest({
      strategistOutput: makeStrategistOutput(),
      examHorizon: [],
      tacticianPick: makeTacticianOutput(),
      capstoneEvent: null,
      todayIso: "2026-05-10",
    });
    // Day 1 was Tactician's pick (concept-loops). Day 2 should be the
    // next nextConcept that ISN'T concept-loops, resolved to its
    // display name.
    expect(digest.days[1]!.focus).toBe("Recursion");
    expect(digest.days[2]!.focus).toBe("List comprehensions");
  });

  it("pads with a riskFlag-driven 'Light review' entry when nextConcepts run out", () => {
    const digest = buildStrategistPlanDigest({
      strategistOutput: makeStrategistOutput({
        // Strategist's prompt tells it to skip Tactician's concept, but
        // we test the defense-in-depth filter by including it explicitly.
        // Only one entry, matching Tactician → all post-Day-1 must pad.
        nextConcepts: [
          {
            conceptId: "concept-loops",
            estimatedMinutes: 30,
            rationale: "Repair the loop misconception.",
          },
          {
            conceptId: "concept-loops",
            estimatedMinutes: 30,
            rationale: "Repair the loop misconception, again.",
          },
        ],
        riskFlags: [
          {
            kind: "behind",
            conceptId: "concept-list-comp",
            message: "Mastery gap on list comprehensions.",
          },
        ],
      }),
      examHorizon: [
        { examName: "Midterm 2", dueDate: "2026-05-13", weightPct: 30 },
      ],
      tacticianPick: makeTacticianOutput(),
      capstoneEvent: null,
      todayIso: "2026-05-10",
    });
    expect(digest.days).toHaveLength(5);
    expect(digest.days[1]!.focus).toContain("Light review");
    expect(digest.days[1]!.focus).toContain("List comprehensions");
    expect(digest.days[1]!.rationale).toContain("Mastery gap");
  });

  // V3.2 — once riskFlags degrades to [], the digest must still
  // produce 3–5 days. Day 1 is Tactician's pick; Days 2..N come from
  // nextConcepts; padding falls back to a "Light review" of Tactician's
  // concept rather than the (missing) riskFlag concept.
  it("V3.2 — produces 3–5 days when riskFlags=[] (load-bearing nextConcepts still fills Days 2..N)", () => {
    const digest = buildStrategistPlanDigest({
      strategistOutput: makeStrategistOutput({ riskFlags: [] }),
      examHorizon: [
        { examName: "Final", dueDate: "2026-05-14", weightPct: 30 },
      ],
      tacticianPick: makeTacticianOutput(),
      capstoneEvent: "Final — Thursday",
      todayIso: "2026-05-11",
    });
    expect(digest.days.length).toBeGreaterThanOrEqual(3);
    expect(digest.days.length).toBeLessThanOrEqual(5);
    // Day 1 mirrors Tactician's pick verbatim.
    expect(digest.days[0]!.focus).toBe("Repair loop tracing");
    // Days 2..N draw from nextConcepts (not from riskFlags).
    expect(digest.days[1]!.focus).toBe("Recursion");
    expect(digest.days[2]!.focus).toBe("List comprehensions");
    expect(digest.capstoneEvent).toBe("Final — Thursday");
  });

  it("clamps day estimatedMinutes to [15, 60]", () => {
    const digest = buildStrategistPlanDigest({
      strategistOutput: makeStrategistOutput({
        nextConcepts: [
          {
            conceptId: "concept-recursion",
            estimatedMinutes: 60, // schema already caps at 60; verifies pass-through
            rationale: "ok",
          },
          {
            conceptId: "concept-list-comp",
            estimatedMinutes: 15, // schema floor; verifies pass-through
            rationale: "ok",
          },
        ],
      }),
      examHorizon: [],
      tacticianPick: makeTacticianOutput(),
      capstoneEvent: null,
      todayIso: "2026-05-10",
    });
    expect(digest.days[1]!.estimatedMinutes).toBe(60);
    expect(digest.days[2]!.estimatedMinutes).toBe(15);
  });

  it("never emits a digest day whose focus or dayLabel contains a banned token", () => {
    const digest = buildStrategistPlanDigest({
      strategistOutput: makeStrategistOutput(),
      examHorizon: [],
      tacticianPick: makeTacticianOutput(),
      capstoneEvent: null,
      todayIso: "2026-05-10",
    });
    const visible = digest.days
      .map((d) => `${d.dayLabel} ${d.focus} ${d.rationale}`)
      .join(" | ");
    for (const tok of STUDENT_FACING_BANNED_TOKENS) {
      expect(
        new RegExp(`\\b${tok}\\b`, "i").test(visible),
        `banned token "${tok}" leaked into digest`,
      ).toBe(false);
    }
  });
});

// ─── V3.3 — buildStrategistCandidates (pre-loaded context) ────────

describe("buildStrategistCandidates", () => {
  function makeNode(
    overrides: Partial<{
      id: string;
      name: string;
      mastery: number;
      isToday: boolean;
      isMastered: boolean;
      confidencePct: number;
      gradeImpactPct: number;
      reasonRecommended: string;
      nextBestAction:
        | "study"
        | "review"
        | "practice"
        | "unblock_prereq"
        | "skip";
    }> = {},
  ) {
    return {
      id: "concept-x",
      name: "Concept X",
      mastery: 40,
      isToday: false,
      isMastered: false,
      confidencePct: 70,
      gradeImpactPct: 5,
      reasonRecommended: "Recommended because mastery is low.",
      nextBestAction: "study" as const,
      ...overrides,
    };
  }

  function makeTacticianOutput(nodes: ReturnType<typeof makeNode>[]): PathPlannerOutput {
    return {
      bestNextAction: {
        kind: "session",
        title: "Repair loop tracing",
        why: {
          summary: "ok",
          evidence: {
            fromAssessment: null,
            fromMaterial: null,
            fromMastery: null,
            fromDeadline: null,
            fromMemory: null,
            confidencePct: 60,
          },
        },
        topicId: null,
        conceptId: "concept-loops",
        missionId: null,
        estimatedMinutes: 25,
      },
      projectedGrade: { score: 80, label: "B-" },
      mountainNodes: nodes,
      edges: [],
    };
  }

  it("returns empty array when mountainNodes is empty (caller skips Strategist)", () => {
    const out = buildStrategistCandidates(makeTacticianOutput([]));
    expect(out).toEqual([]);
  });

  it("filters out mastered concepts (Strategist's job is to pick what's next)", () => {
    const out = buildStrategistCandidates(
      makeTacticianOutput([
        makeNode({ id: "c1", name: "Already mastered", isMastered: true }),
        makeNode({ id: "c2", name: "Not yet", isMastered: false, mastery: 35 }),
        makeNode({ id: "c3", name: "Also done", isMastered: true }),
        makeNode({ id: "c4", name: "Still working", isMastered: false, mastery: 50 }),
      ]),
    );
    expect(out.map((c) => c.conceptId)).toEqual(["c2", "c4"]);
  });

  it("preserves Tactician's node ordering (weakest + highest-impact first)", () => {
    const out = buildStrategistCandidates(
      makeTacticianOutput([
        makeNode({ id: "weak", mastery: 20, isMastered: false }),
        makeNode({ id: "mid", mastery: 55, isMastered: false }),
        makeNode({ id: "barely", mastery: 70, isMastered: false }),
      ]),
    );
    expect(out.map((c) => c.conceptId)).toEqual(["weak", "mid", "barely"]);
  });

  it("caps output at 25 (matches strategist-in-band input schema)", () => {
    const nodes = Array.from({ length: 40 }, (_, i) =>
      makeNode({ id: `c-${i}`, name: `Concept ${i}`, isMastered: false }),
    );
    const out = buildStrategistCandidates(makeTacticianOutput(nodes));
    expect(out).toHaveLength(25);
  });

  it("forwards reasonRecommended + nextBestAction verbatim from Tactician", () => {
    const out = buildStrategistCandidates(
      makeTacticianOutput([
        makeNode({
          id: "c1",
          name: "Loops",
          mastery: 38,
          isMastered: false,
          reasonRecommended: "Prereq for Recursion (next week's exam)",
          nextBestAction: "practice",
        }),
        makeNode({
          id: "c2",
          name: "Recursion",
          mastery: 22,
          isMastered: false,
          reasonRecommended: "Lowest mastery in Ch. 3",
          nextBestAction: "study",
        }),
      ]),
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({
      conceptId: "c1",
      name: "Loops",
      mastery: 38,
      isMastered: false,
      reasonRecommended: "Prereq for Recursion (next week's exam)",
      nextBestAction: "practice",
    });
    expect(out[1]!.nextBestAction).toBe("study");
  });

  it("V3.3 skip-guard math: < 2 candidates triggers caller-side V2 fallback (no Strategist call)", () => {
    // Tactician produced only 1 unmastered concept (the rest are mastered).
    // session.ts checks `conceptCandidates.length >= 2` before invoking
    // strategistInBandAgent; below the floor, it short-circuits to V2.
    const out = buildStrategistCandidates(
      makeTacticianOutput([
        makeNode({ id: "c1", isMastered: true }),
        makeNode({ id: "c2", isMastered: false, mastery: 30 }),
        makeNode({ id: "c3", isMastered: true }),
      ]),
    );
    expect(out.length).toBeLessThan(2);
    // Conditional that runCouncilSession uses:
    expect(out.length >= 2).toBe(false);
  });

  it("V3.3 skip-guard math: ≥ 2 candidates lets Strategist run", () => {
    const out = buildStrategistCandidates(
      makeTacticianOutput([
        makeNode({ id: "c1", isMastered: false, mastery: 30 }),
        makeNode({ id: "c2", isMastered: false, mastery: 40 }),
        makeNode({ id: "c3", isMastered: false, mastery: 60 }),
      ]),
    );
    expect(out).toHaveLength(3);
    expect(out.length >= 2).toBe(true);
  });

  // ── V4.0.1 — exclude Tactician's pick from candidates ────────────
  //
  // `makeTacticianOutput` above sets `bestNextAction.conceptId =
  // "concept-loops"`. These tests put a `mountainNodes` entry with that
  // id and assert the filter strips it. The schema requires
  // `nextConcepts.min(2)` AFTER the model drops Tactician's pick, so
  // the gate count must match the post-removal count, not the raw one.

  it("V4.0.1 excludes Tactician's current conceptId from candidates", () => {
    const out = buildStrategistCandidates(
      makeTacticianOutput([
        makeNode({ id: "concept-loops", isMastered: false, mastery: 0 }),
        makeNode({ id: "concept-recursion", isMastered: false, mastery: 30 }),
        makeNode({ id: "concept-trees", isMastered: false, mastery: 45 }),
      ]),
    );
    expect(out.map((c) => c.conceptId)).toEqual([
      "concept-recursion",
      "concept-trees",
    ]);
    expect(out.map((c) => c.conceptId)).not.toContain("concept-loops");
  });

  it("V4.0.1 2 unmastered nodes with one being Tactician's pick → length 1 (Strategist skipped)", () => {
    // Reproduces the BUS 284 06:33 UTC failure: `mountainNodes` has 2
    // unmastered entries and `bestNextAction.conceptId` is one of them.
    // Pre-fix this returned length 2 (gate passed), then Strategist's
    // schema rejected `nextConcepts.min(2)` after dedup. Post-fix the
    // gate's `>= 2` check fails cleanly and runCouncilSession emits
    // "skipping strategist (insufficient concept candidates)".
    const out = buildStrategistCandidates(
      makeTacticianOutput([
        makeNode({ id: "concept-loops", isMastered: false, mastery: 0 }),
        makeNode({ id: "concept-recursion", isMastered: false, mastery: 30 }),
      ]),
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.conceptId).toBe("concept-recursion");
    // Caller-side gate that runCouncilSession uses:
    expect(out.length >= 2).toBe(false);
  });

  it("V4.0.1 3 unmastered nodes with one being Tactician's pick → length 2 (Strategist runs)", () => {
    // The V3.3 happy path. Tactician produced 3 mountainNodes, one is
    // its own pick; the other two feed Strategist's `nextConcepts`.
    const out = buildStrategistCandidates(
      makeTacticianOutput([
        makeNode({ id: "concept-loops", isMastered: false, mastery: 0 }),
        makeNode({ id: "concept-recursion", isMastered: false, mastery: 30 }),
        makeNode({ id: "concept-trees", isMastered: false, mastery: 45 }),
      ]),
    );
    expect(out).toHaveLength(2);
    expect(out.map((c) => c.conceptId)).toEqual([
      "concept-recursion",
      "concept-trees",
    ]);
    expect(out.length >= 2).toBe(true);
  });

  it("V4.0.1 with Tactician conceptId null, no candidates are filtered out", () => {
    // Defensive: `bestNextAction.conceptId` is nullable in the schema.
    // When null, the V4.0.1 filter should be a no-op (no id matches
    // null), and existing V3.3 mastery-only filtering applies.
    const base = makeTacticianOutput([
      makeNode({ id: "c1", isMastered: false, mastery: 20 }),
      makeNode({ id: "c2", isMastered: false, mastery: 40 }),
      makeNode({ id: "c3", isMastered: true }),
    ]);
    base.bestNextAction.conceptId = null;
    const out = buildStrategistCandidates(base);
    expect(out.map((c) => c.conceptId)).toEqual(["c1", "c2"]);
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
