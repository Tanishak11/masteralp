import { describe, it, expect } from "vitest";
import {
  parseSyllabusFromText,
  validateParseQuality,
  PARSE_READY_THRESHOLD,
} from "@/lib/services/syllabus-parser";
import type { AIProvider, GenerateTextOptions } from "@/lib/ai/provider";
import type { ParsedSyllabus } from "@/lib/types/syllabus";

// ───────────────────────────────────────────────────────────────────────────
//  Phase A quality + enrichment tests
//
//  Covers:
//    - validateParseQuality weights + sparse-area detection
//    - Coverage ratio math across a range of input densities
//    - enrichSparseAreas() fires when coverage < 0.6, and MERGES results
//      into the primary parse without duplicating weeks/lessons
//    - NEEDS_REVIEW threshold (0.75) semantics
//    - Week 1 clone bug regression: missing dates drops score correctly
// ───────────────────────────────────────────────────────────────────────────

function stubProvider(responses: (string | null)[]): AIProvider {
  let i = 0;
  return {
    async generateText(_opts: GenerateTextOptions) {
      const r = responses[Math.min(i, responses.length - 1)];
      i += 1;
      return r;
    },
    generateExplanation: async () => "",
    generatePracticeQuestions: async () => [],
    generateTeacherSummary: async () => "",
  };
}

// A fully-dense 3-week parse — every week has dates, every lesson has
// topics/concepts, every graded keydate has coverage. Should score ~1.0.
function denseParseJson() {
  return JSON.stringify({
    termStartDate: "2026-09-14",
    termEndDate: "2026-10-04",
    title: "CS 47 dense",
    officeHours: [{ person: "Prof", time: "Mon 2-4pm", location: "Office 3D" }],
    gradingPolicy: { latePolicy: "10% per day", regradePolicy: null, curveMode: "absolute" },
    weeks: [1, 2, 3].map((n) => ({
      weekNumber: n,
      startDate: `2026-09-${14 + (n - 1) * 7}`,
      endDate: `2026-09-${20 + (n - 1) * 7}`,
      title: `Week ${n}`,
      theme: null,
      isBreak: false,
      textbookChapters: [`Ch ${n}`],
      estimatedStudentHours: 6,
      lessons: [
        {
          lessonNumber: 1,
          globalLessonNumber: n,
          kind: "LECTURE",
          title: `Lecture ${n}`,
          summary: null,
          scheduledAt: null,
          durationMinutes: 50,
          topics: ["Variables"],
          concepts: ["Primitive types"],
          objectives: [],
          readings: [{ source: "Textbook", chapters: `${n}.1`, pages: null, priority: "required" }],
          learningOutcomes: ["Declare a variable"],
          prerequisiteConcepts: [],
        },
      ],
    })),
    keyDates: [
      {
        type: "MIDTERM",
        title: "Midterm",
        description: null,
        date: "2026-10-28",
        endDate: null,
        gradeWeight: 0.2,
        weightDisplay: "20%",
        specText: "Covers Weeks 1–3",
        rubricCriteria: null,
        skills: ["Variables"],
        coverage: [1, 2, 3],
        partnerMode: "individual",
        estimatedHours: 3,
      },
    ],
    gradeBreakdown: null,
    confidence: 0.9,
    warnings: [],
  });
}

// A parse where weeks 2–3 have null dates and lesson metadata is missing.
// Simulates the bug that sent CS 47 to its Jan 22 clone state.
function sparseParseJson() {
  return JSON.stringify({
    termStartDate: "2026-09-14",
    termEndDate: "2026-10-04",
    title: "CS 47 sparse",
    officeHours: [],
    gradingPolicy: null,
    weeks: [
      {
        weekNumber: 1,
        startDate: "2026-09-14",
        endDate: "2026-09-20",
        title: "W1",
        theme: null,
        isBreak: false,
        textbookChapters: [],
        estimatedStudentHours: null,
        lessons: [
          {
            lessonNumber: 1,
            globalLessonNumber: 1,
            kind: "LECTURE",
            title: "Lecture 1",
            summary: null,
            scheduledAt: null,
            durationMinutes: null,
            topics: ["Variables"],
            concepts: [],
            objectives: [],
            readings: [],
            learningOutcomes: [],
            prerequisiteConcepts: [],
          },
        ],
      },
      {
        weekNumber: 2,
        startDate: null,
        endDate: null,
        title: null,
        theme: null,
        isBreak: false,
        textbookChapters: [],
        estimatedStudentHours: null,
        lessons: [],
      },
      {
        weekNumber: 3,
        startDate: null,
        endDate: null,
        title: null,
        theme: null,
        isBreak: false,
        textbookChapters: [],
        estimatedStudentHours: null,
        lessons: [
          {
            lessonNumber: 1,
            globalLessonNumber: 3,
            kind: "LECTURE",
            title: "Bare lesson",
            summary: null,
            scheduledAt: null,
            durationMinutes: null,
            topics: [],
            concepts: [],
            objectives: [],
            readings: [],
            learningOutcomes: [],
            prerequisiteConcepts: [],
          },
        ],
      },
    ],
    keyDates: [
      {
        type: "MIDTERM",
        title: "Midterm",
        description: null,
        date: "2026-10-28",
        endDate: null,
        gradeWeight: null,
        weightDisplay: null,
        specText: null,
        rubricCriteria: null,
        skills: [],
        coverage: null,
        partnerMode: null,
        estimatedHours: null,
      },
    ],
    gradeBreakdown: null,
    confidence: 0.4,
    warnings: [],
  });
}

// Enrichment pass for the sparse scenario — fills in weeks 2–3 with real
// dates + lesson metadata.
function sparseWeeksEnrichmentJson() {
  return JSON.stringify({
    weeks: [
      {
        weekNumber: 2,
        startDate: "2026-09-21",
        endDate: "2026-09-27",
        title: "W2 enriched",
        theme: null,
        isBreak: false,
        textbookChapters: ["Ch 2"],
        estimatedStudentHours: 5,
        lessons: [
          {
            lessonNumber: 1,
            globalLessonNumber: 2,
            kind: "LECTURE",
            title: "Lecture 2",
            summary: null,
            scheduledAt: null,
            durationMinutes: 50,
            topics: ["Loops"],
            concepts: [],
            objectives: [],
            readings: [],
            learningOutcomes: ["Write a for-loop"],
            prerequisiteConcepts: [],
          },
        ],
      },
      {
        weekNumber: 3,
        startDate: "2026-09-28",
        endDate: "2026-10-04",
        title: "W3 enriched",
        theme: null,
        isBreak: false,
        textbookChapters: [],
        estimatedStudentHours: null,
        lessons: [], // Bare lesson already in primary; don't duplicate
      },
    ],
  });
}

// Enrichment pass for the Midterm — fills in coverage + specText.
function sparseDeliverableEnrichmentJson() {
  return JSON.stringify({
    keyDates: [
      {
        title: "Midterm",
        specText: "Covers Weeks 1–5. Two-hour written exam.",
        rubricCriteria: null,
        coverage: [1, 2, 3, 4, 5],
        skills: ["Variables", "Loops"],
      },
    ],
  });
}

describe("validateParseQuality", () => {
  it("dense parse scores close to 1.0", () => {
    const parsed = JSON.parse(denseParseJson()) as ParsedSyllabus;
    const q = validateParseQuality(parsed);
    expect(q.coverageRatio).toBeGreaterThan(0.95);
    expect(q.sparseWeekNumbers).toHaveLength(0);
    expect(q.sparseGradedDeliverableTitles).toHaveLength(0);
  });

  it("sparse parse scores below 0.6 and lists sparse areas", () => {
    const parsed = JSON.parse(sparseParseJson()) as ParsedSyllabus;
    const q = validateParseQuality(parsed);
    expect(q.coverageRatio).toBeLessThan(0.6);
    expect(q.sparseWeekNumbers).toEqual(expect.arrayContaining([2, 3]));
    expect(q.sparseGradedDeliverableTitles).toContain("Midterm");
  });

  it("flags parses below the READY threshold", () => {
    const parsed = JSON.parse(sparseParseJson()) as ParsedSyllabus;
    const q = validateParseQuality(parsed);
    expect(q.coverageRatio).toBeLessThan(PARSE_READY_THRESHOLD);
  });

  it("break weeks don't count against lesson signal", () => {
    // A break week legitimately has zero lessons. validateParseQuality
    // should not penalise that — it's not the same as a regular week with
    // empty lessons.
    const parsed = {
      termStartDate: "2026-09-14",
      termEndDate: "2026-09-20",
      title: null,
      officeHours: [],
      gradingPolicy: null,
      weeks: [
        {
          weekNumber: 1,
          startDate: "2026-09-14",
          endDate: "2026-09-20",
          title: null,
          theme: null,
          isBreak: true,
          textbookChapters: [],
          estimatedStudentHours: null,
          lessons: [],
        },
      ],
      keyDates: [],
      gradeBreakdown: null,
      confidence: 0.9,
      warnings: [],
    } as ParsedSyllabus;
    const q = validateParseQuality(parsed);
    // Week has dates + no lessons to score → weekScore=1, lessonScore=1 (no lessons),
    // deliverableScore=1 (no deliverables) → coverageRatio should be 1.
    expect(q.coverageRatio).toBe(1);
  });
});

describe("parseSyllabusFromText — enrichment on sparse parse", () => {
  it("calls both enrichment passes when coverage < 0.6 and merges the results", async () => {
    // Response sequence: primary parse (sparse) → sparse-weeks enrichment → sparse-deliverables enrichment
    const provider = stubProvider([
      sparseParseJson(),
      sparseWeeksEnrichmentJson(),
      sparseDeliverableEnrichmentJson(),
    ]);
    const result = await parseSyllabusFromText({
      rawText: "dummy syllabus text",
      provider,
    });

    expect(result.enrichmentUsed).toBe(true);
    // Week 2 should now have dates + a lesson (from enrichment).
    // Dates flow through normalizeInPlace as raw strings unless overlap
    // trimming re-serializes them — so the exact string the LLM emitted
    // is what we expect here.
    const w2 = result.parsed.weeks.find((w) => w.weekNumber === 2);
    expect(w2).toBeDefined();
    expect(w2?.startDate).toBe("2026-09-21");
    expect(w2?.lessons.length).toBeGreaterThan(0);
    // Week 3 enrichment has an empty lessons array — the primary parse
    // already had one lesson there, which should be preserved (not
    // overwritten with an empty array).
    const w3 = result.parsed.weeks.find((w) => w.weekNumber === 3);
    expect(w3?.startDate).toBe("2026-09-28");
    expect(w3?.lessons.length).toBe(1);
    expect(w3?.lessons[0].title).toBe("Bare lesson");
    // Midterm should now have coverage + specText.
    const midterm = result.parsed.keyDates.find((k) => k.title === "Midterm");
    expect(midterm?.coverage).toEqual([1, 2, 3, 4, 5]);
    expect(midterm?.specText).toContain("Covers Weeks 1–5");
  });

  it("does not run enrichment on a dense parse", async () => {
    // Only one response in the queue — if the parser tried to enrich, the
    // stub provider would return the dense JSON again (wrong shape for
    // enrichment schemas), and the merge would see no new data.
    const provider = stubProvider([denseParseJson()]);
    const result = await parseSyllabusFromText({
      rawText: "dummy",
      provider,
    });
    expect(result.enrichmentUsed).toBe(false);
    expect(result.quality.coverageRatio).toBeGreaterThan(0.95);
  });

  it("never hallucinates new weeks — enrichment only fills existing weeks", async () => {
    // Craft an enrichment response that tries to add a Week 99 that the
    // primary parse didn't emit. mergeSparseWeeks should refuse it.
    const hallucinatedEnrichment = JSON.stringify({
      weeks: [
        {
          weekNumber: 99,
          startDate: "2030-01-01",
          endDate: "2030-01-07",
          title: "HALLUCINATED",
          theme: null,
          isBreak: false,
          textbookChapters: [],
          estimatedStudentHours: null,
          lessons: [],
        },
      ],
    });
    const provider = stubProvider([
      sparseParseJson(),
      hallucinatedEnrichment,
      // Deliverables enrichment stub so the second pass doesn't throw.
      JSON.stringify({ keyDates: [] }),
    ]);
    const result = await parseSyllabusFromText({
      rawText: "dummy",
      provider,
    });
    expect(result.parsed.weeks.find((w) => w.weekNumber === 99)).toBeUndefined();
  });
});
