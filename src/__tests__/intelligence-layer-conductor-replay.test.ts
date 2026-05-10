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
import { loadCachedConductorReasoning } from "@/lib/services/intelligence-layer";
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
