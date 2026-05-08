import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

// ──────────────────────────────────────────────────────────────────
// Service-level tests for getMisconceptionHeatmap.
//
// We mock Prisma so the test runs in milliseconds without a database.
// The fixtures are wired so that:
//   - student "s-alice" is confidently wrong on concept "c-bigO" twice
//     and on "c-recursion" once.
//   - student "s-bob" is confidently wrong on "c-bigO" once.
//   - student "s-carol" has wrong-but-low-confidence answers (filtered
//     out by the service).
// Expected output:
//   - concept order:  c-bigO (3 total) > c-recursion (1 total)
//   - student order:  s-alice (3) > s-bob (1)
//   - cells:          [alice/bigO=2, alice/recursion=1, bob/bigO=1]
//   - error-type roll-up: alice/bigO top type = CONCEPTUAL (seen 2×)
// ──────────────────────────────────────────────────────────────────

vi.mock("@/lib/db", () => ({
  db: {
    attemptResponse: { findMany: vi.fn() },
    concept: { findMany: vi.fn() },
    user: { findMany: vi.fn() },
  },
}));

let getMisconceptionHeatmap: typeof import(
  "@/lib/services/misconception-heatmap"
).getMisconceptionHeatmap;

beforeAll(async () => {
  const mod = await import("@/lib/services/misconception-heatmap");
  getMisconceptionHeatmap = mod.getMisconceptionHeatmap;
});

const responses = [
  // alice — c-bigO × 2, both CONCEPTUAL
  {
    attempt: { studentId: "s-alice" },
    question: { id: "q1", concepts: [{ conceptId: "c-bigO" }] },
    errorType: "CONCEPTUAL",
  },
  {
    attempt: { studentId: "s-alice" },
    question: { id: "q2", concepts: [{ conceptId: "c-bigO" }] },
    errorType: "CONCEPTUAL",
  },
  // alice — c-recursion × 1, PROCEDURAL
  {
    attempt: { studentId: "s-alice" },
    question: { id: "q3", concepts: [{ conceptId: "c-recursion" }] },
    errorType: "PROCEDURAL",
  },
  // bob — c-bigO × 1, CARELESS
  {
    attempt: { studentId: "s-bob" },
    question: { id: "q4", concepts: [{ conceptId: "c-bigO" }] },
    errorType: "CARELESS",
  },
];

const concepts = [
  { id: "c-bigO", name: "Big-O notation" },
  { id: "c-recursion", name: "Recursion" },
];

const users = [
  { id: "s-alice", name: "Alice Anderson" },
  { id: "s-bob", name: "Bob Becker" },
];

describe("getMisconceptionHeatmap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("aggregates confident-wrong responses into the (concept × student) grid", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.attemptResponse.findMany).mockResolvedValue(
      responses as never,
    );
    vi.mocked(db.concept.findMany).mockResolvedValue(concepts as never);
    vi.mocked(db.user.findMany).mockResolvedValue(users as never);

    const heatmap = await getMisconceptionHeatmap("course-1");

    // Concepts ranked by total confident-wrong count, descending.
    expect(heatmap.concepts.map((c) => c.id)).toEqual([
      "c-bigO",
      "c-recursion",
    ]);
    expect(heatmap.concepts[0]).toMatchObject({
      title: "Big-O notation",
      totalConfidentWrong: 3,
      studentsAffected: 2,
    });
    expect(heatmap.concepts[1]).toMatchObject({
      title: "Recursion",
      totalConfidentWrong: 1,
      studentsAffected: 1,
    });

    // Students ranked by total confident-wrong count, descending.
    expect(heatmap.students.map((s) => s.id)).toEqual(["s-alice", "s-bob"]);
    // Initials only — never raw names on the wire.
    expect(heatmap.students[0].initials).toBe("AA");
    expect(heatmap.students[1].initials).toBe("BB");
    expect(heatmap.students[0].totalConfidentWrong).toBe(3);
    expect(heatmap.students[1].totalConfidentWrong).toBe(1);

    // Three populated cells.
    expect(heatmap.cells).toHaveLength(3);
    const aliceBigO = heatmap.cells.find(
      (c) => c.studentId === "s-alice" && c.conceptId === "c-bigO",
    );
    expect(aliceBigO?.confidentWrong).toBe(2);
    expect(aliceBigO?.topErrorType).toBe("CONCEPTUAL");
    const aliceRecursion = heatmap.cells.find(
      (c) =>
        c.studentId === "s-alice" && c.conceptId === "c-recursion",
    );
    expect(aliceRecursion?.confidentWrong).toBe(1);
    expect(aliceRecursion?.topErrorType).toBe("PROCEDURAL");
    const bobBigO = heatmap.cells.find(
      (c) => c.studentId === "s-bob" && c.conceptId === "c-bigO",
    );
    expect(bobBigO?.confidentWrong).toBe(1);
    expect(bobBigO?.topErrorType).toBe("CARELESS");
  });

  it("returns a clean empty payload when there are no confident-wrong rows", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.attemptResponse.findMany).mockResolvedValue([] as never);

    const heatmap = await getMisconceptionHeatmap("course-empty");
    expect(heatmap.students).toEqual([]);
    expect(heatmap.concepts).toEqual([]);
    expect(heatmap.cells).toEqual([]);
    // concept.findMany / user.findMany should never have been called.
    expect(db.concept.findMany).not.toHaveBeenCalled();
    expect(db.user.findMany).not.toHaveBeenCalled();
  });

  it("never emits raw names — students appear as initials only", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.attemptResponse.findMany).mockResolvedValue(
      responses as never,
    );
    vi.mocked(db.concept.findMany).mockResolvedValue(concepts as never);
    vi.mocked(db.user.findMany).mockResolvedValue(users as never);

    const heatmap = await getMisconceptionHeatmap("course-1");
    const serialised = JSON.stringify(heatmap);

    expect(serialised).not.toContain("Alice Anderson");
    expect(serialised).not.toContain("Bob Becker");
    expect(serialised).toContain("AA");
    expect(serialised).toContain("BB");
  });

  it("filters confident-wrong by HIGH/VERY_HIGH at the database query layer", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.attemptResponse.findMany).mockResolvedValue([] as never);

    await getMisconceptionHeatmap("course-1");

    const callArgs = vi.mocked(db.attemptResponse.findMany).mock.calls[0]?.[0];
    expect(callArgs?.where).toMatchObject({
      isCorrect: false,
      confidence: { in: ["HIGH", "VERY_HIGH"] },
      attempt: { assessment: { courseId: "course-1" } },
    });
  });

  it("respects the topConcepts cap", async () => {
    const { db } = await import("@/lib/db");
    // Generate responses for 30 distinct concepts.
    const manyConceptResponses = Array.from({ length: 30 }, (_, i) => ({
      attempt: { studentId: "s-alice" },
      question: {
        id: `q${i}`,
        concepts: [{ conceptId: `c-${i}` }],
      },
      errorType: "CONCEPTUAL" as const,
    }));
    const manyConcepts = Array.from({ length: 30 }, (_, i) => ({
      id: `c-${i}`,
      name: `Concept ${i}`,
    }));
    vi.mocked(db.attemptResponse.findMany).mockResolvedValue(
      manyConceptResponses as never,
    );
    vi.mocked(db.concept.findMany).mockResolvedValue(manyConcepts as never);
    vi.mocked(db.user.findMany).mockResolvedValue([
      { id: "s-alice", name: "Alice Anderson" },
    ] as never);

    const heatmap = await getMisconceptionHeatmap("course-1", {
      topConcepts: 10,
    });
    expect(heatmap.concepts).toHaveLength(10);
  });
});
