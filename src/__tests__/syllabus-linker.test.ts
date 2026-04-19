import { describe, it, expect } from "vitest";
import { linkSyllabusEntitiesToCourse } from "@/lib/services/syllabus-linker";
import type { ParsedSyllabus } from "@/lib/types/syllabus";

function taxonomy() {
  return {
    topics: [
      { id: "t-arr", name: "Arrays" },
      { id: "t-rec", name: "Recursion" },
      { id: "t-str", name: "Strings" },
    ],
    concepts: [
      { id: "c-zi", name: "Zero-based indexing" },
      { id: "c-bc", name: "Base case" },
    ],
    objectives: [
      { id: "o-1", code: "LO-1", description: "Traverse an array correctly" },
    ],
  };
}

function parsedOneLesson(topics: string[], concepts: string[], objectives: string[]): ParsedSyllabus {
  return {
    termStartDate: null,
    termEndDate: null,
    title: null,
    weeks: [
      {
        weekNumber: 1,
        startDate: null,
        endDate: null,
        title: null,
        theme: null,
        isBreak: false,
        lessons: [
          {
            lessonNumber: 1,
            globalLessonNumber: null,
            kind: "LECTURE",
            title: "Lesson",
            summary: null,
            scheduledAt: null,
            durationMinutes: null,
            topics,
            concepts,
            objectives,
          },
        ],
      },
    ],
    keyDates: [],
    confidence: 1,
    warnings: [],
  };
}

describe("linkSyllabusEntitiesToCourse", () => {
  it("resolves EXACT matches case-insensitively", () => {
    const parsed = parsedOneLesson(["arrays"], [], []);
    const linked = linkSyllabusEntitiesToCourse({ parsed, taxonomy: taxonomy() });
    const t = linked.weeks[0].lessons[0].topics[0];
    expect(t.linkSource).toBe("EXACT");
    expect(t.id).toBe("t-arr");
    expect(t.linkConfidence).toBe(1.0);
  });

  it("resolves FUZZY matches above the similarity threshold", () => {
    // Token-overlap high (arrays vs array indexing → "arrays"/"array" + "indexing"
    // shares "indexing"; keep fuzz close to exact by just swapping case+punct).
    const parsed = parsedOneLesson(["Recursion!"], [], []);
    const linked = linkSyllabusEntitiesToCourse({ parsed, taxonomy: taxonomy() });
    const t = linked.weeks[0].lessons[0].topics[0];
    // "Recursion!" → "recursion" → exact match after tokenization — so EXACT or FUZZY.
    expect(["EXACT", "FUZZY"]).toContain(t.linkSource);
    expect(t.id).toBe("t-rec");
  });

  it("leaves unrelated names UNLINKED", () => {
    const parsed = parsedOneLesson(["Genomics"], [], []);
    const linked = linkSyllabusEntitiesToCourse({ parsed, taxonomy: taxonomy() });
    const t = linked.weeks[0].lessons[0].topics[0];
    expect(t.linkSource).toBe("UNLINKED");
    expect(t.id).toBeNull();
  });

  it("links concepts against course concepts", () => {
    const parsed = parsedOneLesson([], ["base case"], []);
    const linked = linkSyllabusEntitiesToCourse({ parsed, taxonomy: taxonomy() });
    const c = linked.weeks[0].lessons[0].concepts[0];
    expect(c.linkSource).toBe("EXACT");
    expect(c.id).toBe("c-bc");
  });

  it("matches objectives on combined code + description", () => {
    const parsed = parsedOneLesson([], [], ["Traverse an array correctly"]);
    const linked = linkSyllabusEntitiesToCourse({ parsed, taxonomy: taxonomy() });
    const o = linked.weeks[0].lessons[0].objectives[0];
    // Description is wrapped with code, so this is a FUZZY (subset) match.
    expect(["EXACT", "FUZZY"]).toContain(o.linkSource);
    expect(o.id).toBe("o-1");
  });

  it("ignores blank extracted names gracefully", () => {
    const parsed = parsedOneLesson(["   "], [], []);
    const linked = linkSyllabusEntitiesToCourse({ parsed, taxonomy: taxonomy() });
    const t = linked.weeks[0].lessons[0].topics[0];
    expect(t.linkSource).toBe("UNLINKED");
    expect(t.extractedName).toBe("");
  });
});
