import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// V2.1 — `loadCachedConductorReasoning` queries the latest active
// StudyPlanRecommendation row and reshapes it into a ConductorReasoning.
// Mocking only the one db method we touch keeps the test focused.
vi.mock("@/lib/db", () => ({
  db: {
    studyPlanRecommendation: { findFirst: vi.fn() },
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
  loadCachedConductorReasoning,
  loadCachedPlanView,
  sanitizePlanView,
} from "@/lib/services/intelligence-layer";
import { STUDENT_FACING_BANNED_TOKENS } from "@/lib/agents/council/session-types";

const findFirst = db.studyPlanRecommendation.findFirst as unknown as ReturnType<
  typeof vi.fn
>;

beforeEach(() => {
  findFirst.mockReset();
});
afterEach(() => {
  vi.clearAllMocks();
});

describe("loadCachedConductorReasoning — V2.1 cached-read replay", () => {
  it("returns null when no active recommendation row exists (cold start)", async () => {
    findFirst.mockResolvedValueOnce(null);
    const out = await loadCachedConductorReasoning({
      studentId: "s1",
      courseId: "c1",
    });
    expect(out).toBeNull();
  });

  it("queries with the same active+expires filter the GET route uses", async () => {
    findFirst.mockResolvedValueOnce(null);
    await loadCachedConductorReasoning({ studentId: "s1", courseId: "c1" });
    expect(findFirst).toHaveBeenCalledTimes(1);
    const args = findFirst.mock.calls[0]![0];
    expect(args.where.studentId).toBe("s1");
    expect(args.where.courseId).toBe("c1");
    expect(args.where.status.in).toEqual(["active", "started"]);
    expect(args.where.expiresAt.gt).toBeInstanceOf(Date);
    expect(args.orderBy.createdAt).toBe("desc");
  });

  it("hydrates ConductorReasoning shape from a populated row (incl. resources)", async () => {
    findFirst.mockResolvedValueOnce({
      reasoningCard: {
        whyThis: "Atlas picked this because of recent loop misses.",
        evidenceBullets: [
          "You missed 3 recent loop questions.",
          "Section 4.2 of your textbook covers what tripped you up.",
        ],
        studentSafeExplanation:
          "Atlas picked this because your last few attempts on this stuck.",
      },
      resources: [
        {
          chunkId: "c-abc",
          materialTitle: "Intro to Loops",
          sectionTitle: "§4.2",
          pageNumber: 42,
          displayLabel: "Intro to Loops · §4.2",
          relevanceReason: "Covers chain rule scaffolding",
        },
      ],
    });

    const out = await loadCachedConductorReasoning({
      studentId: "s1",
      courseId: "c1",
    });
    expect(out).not.toBeNull();
    expect(out!.whyThis).toContain("Atlas picked");
    expect(out!.evidenceBullets).toHaveLength(2);
    expect(out!.studentSafeExplanation).toContain("Atlas picked");
    expect(out!.resources).toHaveLength(1);
    expect(out!.resources![0]!.chunkId).toBe("c-abc");
    expect(out!.resources![0]!.displayLabel).toBe("Intro to Loops · §4.2");
  });

  it("returns null when the row exists but reasoningCard is malformed (no whyThis)", async () => {
    findFirst.mockResolvedValueOnce({
      reasoningCard: { evidenceBullets: ["x"] }, // no whyThis
      resources: [],
    });
    const out = await loadCachedConductorReasoning({
      studentId: "s1",
      courseId: "c1",
    });
    expect(out).toBeNull();
  });

  it("defaults missing evidenceBullets / resources to empty arrays", async () => {
    findFirst.mockResolvedValueOnce({
      reasoningCard: {
        whyThis: "Atlas picked this.",
        // evidenceBullets and studentSafeExplanation absent
      },
      resources: null,
    });
    const out = await loadCachedConductorReasoning({
      studentId: "s1",
      courseId: "c1",
    });
    expect(out).not.toBeNull();
    expect(out!.evidenceBullets).toEqual([]);
    expect(out!.resources).toEqual([]);
    expect(out!.studentSafeExplanation).toBe("");
  });

  it("returns null on DB error rather than throwing", async () => {
    findFirst.mockRejectedValueOnce(new Error("connection refused"));
    const out = await loadCachedConductorReasoning({
      studentId: "s1",
      courseId: "c1",
    });
    expect(out).toBeNull();
  });

  it("never produces a ConductorReasoning whose visible fields contain banned tokens (defense in depth)", async () => {
    // The DB row is supposed to be lint-checked at write time, but the
    // hotfix's responsibility is to surface whatever's in the row as-is.
    // This test asserts the basic property: if the row's visible text is
    // clean, the returned object stays clean — no transformation injects
    // an agent name on the way out.
    findFirst.mockResolvedValueOnce({
      reasoningCard: {
        whyThis: "Atlas picked this because of recent misses.",
        evidenceBullets: ["You missed 3 recent loop questions."],
        studentSafeExplanation: "Atlas picked this for you.",
      },
      resources: [],
    });
    const out = await loadCachedConductorReasoning({
      studentId: "s1",
      courseId: "c1",
    });
    const visible = [
      out!.whyThis,
      ...out!.evidenceBullets,
      out!.studentSafeExplanation,
    ].join(" | ");
    for (const tok of STUDENT_FACING_BANNED_TOKENS) {
      expect(
        new RegExp(`\\b${tok}\\b`, "i").test(visible),
        `banned token "${tok}" leaked into hydrated output`,
      ).toBe(false);
    }
  });
});

// ─── V3 — cached plan view (5-day rolling plan) ────────────────────

describe("sanitizePlanView — V3 plan shape coercion", () => {
  it("returns null on null / undefined / non-object", () => {
    expect(sanitizePlanView(null)).toBeNull();
    expect(sanitizePlanView(undefined)).toBeNull();
    expect(sanitizePlanView("oops")).toBeNull();
  });

  it("returns null when days is missing or empty", () => {
    expect(sanitizePlanView({ capstoneEvent: null })).toBeNull();
    expect(sanitizePlanView({ days: [], capstoneEvent: null })).toBeNull();
  });

  it("hydrates a 5-day plan with capstoneEvent string", () => {
    const out = sanitizePlanView({
      capstoneEvent: "Midterm 2 — Friday",
      days: [
        {
          dayLabel: "Today",
          dateIso: "2026-05-10",
          focus: "Repair loop tracing",
          estimatedMinutes: 25,
        },
        {
          dayLabel: "Tomorrow",
          dateIso: "2026-05-11",
          focus: "Recursion warm-up",
          estimatedMinutes: 30,
        },
        {
          dayLabel: "Day 3",
          dateIso: "2026-05-12",
          focus: "List comprehensions",
          estimatedMinutes: 35,
        },
        {
          dayLabel: "Day 4",
          dateIso: "2026-05-13",
          focus: "Mock review",
          estimatedMinutes: 30,
        },
        {
          dayLabel: "Day 5",
          dateIso: "2026-05-14",
          focus: "Calm warm-up",
          estimatedMinutes: 15,
        },
      ],
    });
    expect(out).not.toBeNull();
    expect(out!.days).toHaveLength(5);
    expect(out!.capstoneEvent).toBe("Midterm 2 — Friday");
    expect(out!.days[0]!.focus).toBe("Repair loop tracing");
  });

  it("drops malformed day entries but keeps the valid ones", () => {
    const out = sanitizePlanView({
      capstoneEvent: null,
      days: [
        {
          dayLabel: "Today",
          dateIso: "2026-05-10",
          focus: "Valid day",
          estimatedMinutes: 25,
        },
        { dayLabel: "Broken" /* missing fields */ },
        null,
        {
          dayLabel: "Tomorrow",
          dateIso: "2026-05-11",
          focus: "Valid day 2",
          estimatedMinutes: 30,
        },
      ],
    });
    expect(out).not.toBeNull();
    expect(out!.days).toHaveLength(2);
    expect(out!.days[0]!.focus).toBe("Valid day");
    expect(out!.days[1]!.focus).toBe("Valid day 2");
  });

  it("treats non-string capstoneEvent as null", () => {
    const out = sanitizePlanView({
      capstoneEvent: 123,
      days: [
        {
          dayLabel: "Today",
          dateIso: "2026-05-10",
          focus: "x",
          estimatedMinutes: 25,
        },
      ],
    });
    expect(out!.capstoneEvent).toBeNull();
  });
});

describe("loadCachedPlanView — V3 cached-read replay", () => {
  it("returns null when no active recommendation row exists", async () => {
    findFirst.mockResolvedValueOnce(null);
    const out = await loadCachedPlanView({ studentId: "s1", courseId: "c1" });
    expect(out).toBeNull();
  });

  it("hydrates a 5-day plan from a populated row", async () => {
    findFirst.mockResolvedValueOnce({
      studyPlan: {
        capstoneEvent: "Midterm 2 — Friday",
        days: [
          {
            dayLabel: "Today",
            dateIso: "2026-05-10",
            focus: "Repair loop tracing",
            estimatedMinutes: 25,
          },
          {
            dayLabel: "Tomorrow",
            dateIso: "2026-05-11",
            focus: "Recursion warm-up",
            estimatedMinutes: 30,
          },
          {
            dayLabel: "Day 3",
            dateIso: "2026-05-12",
            focus: "List comprehensions",
            estimatedMinutes: 35,
          },
          {
            dayLabel: "Day 4",
            dateIso: "2026-05-13",
            focus: "Mock review",
            estimatedMinutes: 30,
          },
          {
            dayLabel: "Day 5",
            dateIso: "2026-05-14",
            focus: "Calm warm-up",
            estimatedMinutes: 15,
          },
        ],
      },
    });
    const out = await loadCachedPlanView({ studentId: "s1", courseId: "c1" });
    expect(out).not.toBeNull();
    expect(out!.days).toHaveLength(5);
    expect(out!.days.map((d) => d.dayLabel)).toEqual([
      "Today",
      "Tomorrow",
      "Day 3",
      "Day 4",
      "Day 5",
    ]);
  });

  it("returns null on DB error rather than throwing", async () => {
    findFirst.mockRejectedValueOnce(new Error("db unavailable"));
    const out = await loadCachedPlanView({ studentId: "s1", courseId: "c1" });
    expect(out).toBeNull();
  });

  it("queries with the same active+expires filter as conductor-reasoning", async () => {
    findFirst.mockResolvedValueOnce(null);
    await loadCachedPlanView({ studentId: "s1", courseId: "c1" });
    expect(findFirst).toHaveBeenCalledTimes(1);
    const args = findFirst.mock.calls[0]![0];
    expect(args.where.studentId).toBe("s1");
    expect(args.where.courseId).toBe("c1");
    expect(args.where.status.in).toEqual(["active", "started"]);
    expect(args.where.expiresAt.gt).toBeInstanceOf(Date);
    expect(args.orderBy.createdAt).toBe("desc");
  });

  it("never produces a PlanView whose dayLabel/focus contains banned tokens (defense in depth)", async () => {
    findFirst.mockResolvedValueOnce({
      studyPlan: {
        capstoneEvent: "Midterm 2 — Friday",
        days: [
          {
            dayLabel: "Today",
            dateIso: "2026-05-10",
            focus: "Repair loop tracing",
            estimatedMinutes: 25,
          },
          {
            dayLabel: "Tomorrow",
            dateIso: "2026-05-11",
            focus: "Recursion warm-up",
            estimatedMinutes: 30,
          },
          {
            dayLabel: "Day 3",
            dateIso: "2026-05-12",
            focus: "List comprehensions",
            estimatedMinutes: 35,
          },
        ],
      },
    });
    const out = await loadCachedPlanView({ studentId: "s1", courseId: "c1" });
    const visible = out!.days
      .map((d) => `${d.dayLabel} ${d.focus}`)
      .join(" | ");
    for (const tok of STUDENT_FACING_BANNED_TOKENS) {
      expect(
        new RegExp(`\\b${tok}\\b`, "i").test(visible),
        `banned token "${tok}" leaked into hydrated plan view`,
      ).toBe(false);
    }
  });
});
