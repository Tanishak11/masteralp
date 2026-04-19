import { describe, it, expect } from "vitest";
import { linkKeyDateEntities } from "@/lib/services/syllabus-linker";
import type { ParsedKeyDate } from "@/lib/types/syllabus";

function taxonomy() {
  return {
    topics: [
      { id: "t-arr", name: "Arrays" },
      { id: "t-rec", name: "Recursion" },
    ],
    concepts: [
      { id: "c-bc", name: "Base case" },
      { id: "c-hash", name: "Hash function" },
    ],
    objectives: [] as { id: string; code: string; description: string }[],
  };
}

function kd(overrides: Partial<ParsedKeyDate> = {}): ParsedKeyDate {
  return {
    type: "PROJECT_DUE",
    title: "Project",
    description: null,
    date: "2026-05-11",
    endDate: null,
    gradeWeight: 0.3,
    weightDisplay: "30%",
    specText: null,
    rubricCriteria: null,
    skills: [],
    partnerMode: null,
    estimatedHours: null,
    ...overrides,
  };
}

describe("linkKeyDateEntities", () => {
  it("resolves EXACT topic matches case-insensitively", () => {
    const out = linkKeyDateEntities(kd({ skills: ["arrays"] }), taxonomy());
    expect(out.topics).toHaveLength(1);
    expect(out.topics[0].id).toBe("t-arr");
    expect(out.topics[0].linkSource).toBe("EXACT");
  });

  it("resolves EXACT concept matches", () => {
    const out = linkKeyDateEntities(kd({ skills: ["Base case"] }), taxonomy());
    expect(out.concepts).toHaveLength(1);
    expect(out.concepts[0].id).toBe("c-bc");
    expect(out.concepts[0].linkSource).toBe("EXACT");
  });

  it("parks unmatched names as UNLINKED concepts", () => {
    const out = linkKeyDateEntities(kd({ skills: ["genomics"] }), taxonomy());
    expect(out.topics).toHaveLength(0);
    expect(out.concepts).toHaveLength(1);
    expect(out.concepts[0].linkSource).toBe("UNLINKED");
    expect(out.concepts[0].id).toBeNull();
    expect(out.concepts[0].extractedName).toBe("genomics");
  });

  it("maps a skill that has both topic and concept matches to the stronger side only (EXACT topic vs FUZZY concept)", () => {
    // "Arrays" exists as a topic (EXACT). No concept named "Arrays". Should
    // go to topics, not concepts.
    const out = linkKeyDateEntities(kd({ skills: ["Arrays"] }), taxonomy());
    expect(out.topics).toHaveLength(1);
    expect(out.topics[0].linkSource).toBe("EXACT");
    // Concepts side should not include this extracted name.
    expect(out.concepts.some((c) => c.extractedName === "Arrays")).toBe(false);
  });

  it("preserves scalar graded-deliverable fields on the linked output", () => {
    const input = kd({
      skills: [],
      gradeWeight: 0.25,
      weightDisplay: "25%",
      specText: "Build a compiler for MIPS.",
      rubricCriteria: [
        { criterion: "Correctness", weight: 0.5, description: null, maxPoints: null },
      ],
      partnerMode: "group",
      estimatedHours: 40,
    });
    const out = linkKeyDateEntities(input, taxonomy());
    expect(out.gradeWeight).toBe(0.25);
    expect(out.weightDisplay).toBe("25%");
    expect(out.specText).toContain("MIPS");
    expect(out.rubricCriteria).toHaveLength(1);
    expect(out.partnerMode).toBe("group");
    expect(out.estimatedHours).toBe(40);
  });

  it("handles empty skills list without crashing", () => {
    const out = linkKeyDateEntities(kd({ skills: [] }), taxonomy());
    expect(out.topics).toEqual([]);
    expect(out.concepts).toEqual([]);
  });
});
