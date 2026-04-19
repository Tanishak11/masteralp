import { describe, it, expect } from "vitest";
import {
  parseSyllabusFromText,
  normalizeInPlace,
  SyllabusParseError,
} from "@/lib/services/syllabus-parser";
import type { AIProvider, GenerateTextOptions } from "@/lib/ai/provider";
import type { ParsedSyllabus } from "@/lib/types/syllabus";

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

function validParseJson() {
  return JSON.stringify({
    termStartDate: "2026-09-14",
    termEndDate: "2026-12-18",
    title: "CS 47",
    weeks: [
      {
        weekNumber: 1,
        startDate: "2026-09-14",
        endDate: "2026-09-20",
        title: "Variables",
        theme: null,
        isBreak: false,
        lessons: [
          {
            lessonNumber: 1,
            globalLessonNumber: 1,
            kind: "LECTURE",
            title: "Intro",
            summary: null,
            scheduledAt: null,
            durationMinutes: 50,
            topics: ["Variables"],
            concepts: ["Primitive types"],
            objectives: ["Declare a variable"],
          },
        ],
      },
    ],
    keyDates: [
      { type: "MIDTERM", title: "Midterm", description: null, date: "2026-10-28", endDate: null },
    ],
    confidence: 0.9,
    warnings: [],
  });
}

describe("parseSyllabusFromText", () => {
  it("parses a well-formed LLM response", async () => {
    const provider = stubProvider([validParseJson()]);
    const result = await parseSyllabusFromText({
      rawText: "fake syllabus text long enough",
      provider,
    });
    expect(result.parsed.weeks).toHaveLength(1);
    expect(result.parsed.weeks[0].lessons).toHaveLength(1);
    expect(result.parsed.keyDates).toHaveLength(1);
    expect(result.normalizationWarnings).toHaveLength(0);
  });

  it("retries once on malformed JSON and succeeds on the second attempt", async () => {
    const provider = stubProvider(["{not valid json", validParseJson()]);
    const result = await parseSyllabusFromText({
      rawText: "fake syllabus text long enough",
      provider,
    });
    expect(result.parsed.weeks).toHaveLength(1);
  });

  it("coerces a '30%' weight string to 0.30 and accepts rubricCriteria", async () => {
    const raw = JSON.stringify({
      termStartDate: "2026-09-14",
      termEndDate: "2026-12-18",
      title: null,
      weeks: [
        {
          weekNumber: 1,
          startDate: "2026-09-14",
          endDate: "2026-09-20",
          title: null,
          theme: null,
          isBreak: false,
          lessons: [],
        },
      ],
      keyDates: [
        {
          type: "PROJECT_DUE",
          title: "Final Project",
          description: null,
          date: "2026-05-11",
          endDate: null,
          // Weight as the professor wrote it, not pre-converted.
          gradeWeight: "30%",
          weightDisplay: "30%",
          specText: "Build a small compiler.",
          rubricCriteria: [
            { criterion: "Correctness", weight: "50%", description: null, maxPoints: null },
            { criterion: "Tests", weight: 0.25, description: "Unit tests.", maxPoints: null },
          ],
          skills: ["MIPS", "Recursion"],
          partnerMode: "group",
          estimatedHours: 40,
        },
      ],
      gradeBreakdown: [
        { category: "Midterms", weight: "40%", notes: null },
        { category: "Final Project", weight: 0.3, notes: null },
        { category: "Quizzes", weight: "10%", notes: null },
        { category: "Final Exam", weight: "20%", notes: null },
      ],
      confidence: 0.95,
      warnings: [],
    });
    const provider = stubProvider([raw]);
    const result = await parseSyllabusFromText({
      rawText: "fake syllabus text long enough",
      provider,
    });
    const kd = result.parsed.keyDates[0];
    expect(kd.gradeWeight).toBeCloseTo(0.3, 5);
    expect(kd.weightDisplay).toBe("30%");
    expect(kd.specText).toContain("compiler");
    expect(kd.rubricCriteria).toHaveLength(2);
    expect(kd.rubricCriteria?.[0].weight).toBeCloseTo(0.5, 5);
    expect(kd.rubricCriteria?.[1].weight).toBeCloseTo(0.25, 5);
    expect(kd.skills).toEqual(["MIPS", "Recursion"]);
    expect(kd.partnerMode).toBe("group");
    expect(kd.estimatedHours).toBe(40);
    expect(result.parsed.gradeBreakdown).toHaveLength(4);
    expect(result.parsed.gradeBreakdown?.[0].weight).toBeCloseTo(0.4, 5);
  });

  it("defaults missing graded-deliverable fields to null / empty", async () => {
    // Minimal keyDate — only the fields the OLD schema required.
    const raw = JSON.stringify({
      termStartDate: null,
      termEndDate: null,
      title: null,
      weeks: [],
      keyDates: [
        { type: "HOLIDAY", title: "Break", description: null, date: "2026-11-26", endDate: null },
      ],
      confidence: 0.9,
      warnings: [],
    });
    const provider = stubProvider([raw]);
    const result = await parseSyllabusFromText({
      rawText: "fake syllabus text long enough",
      provider,
    });
    const kd = result.parsed.keyDates[0];
    expect(kd.gradeWeight).toBeNull();
    expect(kd.specText).toBeNull();
    expect(kd.rubricCriteria).toBeNull();
    expect(kd.skills).toEqual([]);
    expect(result.parsed.gradeBreakdown).toBeNull();
  });

  it("throws SyllabusParseError when retry also fails", async () => {
    const provider = stubProvider(["{not valid", "{still not valid"]);
    await expect(
      parseSyllabusFromText({ rawText: "fake syllabus text long enough", provider })
    ).rejects.toBeInstanceOf(SyllabusParseError);
  });

  it("throws on empty input without calling LLM", async () => {
    let called = false;
    const provider: AIProvider = {
      async generateText() {
        called = true;
        return "{}";
      },
      generateExplanation: async () => "",
      generatePracticeQuestions: async () => [],
      generateTeacherSummary: async () => "",
    };
    await expect(parseSyllabusFromText({ rawText: "", provider })).rejects.toBeInstanceOf(
      SyllabusParseError
    );
    expect(called).toBe(false);
  });
});

describe("normalizeInPlace", () => {
  it("flags empty weeks", () => {
    const parsed: ParsedSyllabus = {
      termStartDate: null,
      termEndDate: null,
      title: null,
      weeks: [],
      keyDates: [],
      confidence: 0.5,
      warnings: [],
    };
    const warnings = normalizeInPlace(parsed);
    expect(warnings[0].code).toBe("empty_weeks");
  });

  it("swaps startDate and endDate when reversed", () => {
    const parsed: ParsedSyllabus = {
      termStartDate: null,
      termEndDate: null,
      title: null,
      weeks: [
        {
          weekNumber: 1,
          startDate: "2026-09-20",
          endDate: "2026-09-14", // endDate before startDate
          title: null,
          theme: null,
          isBreak: false,
          lessons: [],
        },
      ],
      keyDates: [],
      confidence: 1,
      warnings: [],
    };
    const warnings = normalizeInPlace(parsed);
    expect(warnings.some((w) => w.code === "week_dates_swapped")).toBe(true);
    expect(new Date(parsed.weeks[0].startDate!).getTime()).toBeLessThan(
      new Date(parsed.weeks[0].endDate!).getTime()
    );
  });

  it("clamps overlapping weeks and records a warning", () => {
    const parsed: ParsedSyllabus = {
      termStartDate: null,
      termEndDate: null,
      title: null,
      weeks: [
        {
          weekNumber: 1,
          startDate: "2026-09-14",
          endDate: "2026-09-30", // overlaps into week 2
          title: null,
          theme: null,
          isBreak: false,
          lessons: [],
        },
        {
          weekNumber: 2,
          startDate: "2026-09-21",
          endDate: "2026-09-27",
          title: null,
          theme: null,
          isBreak: false,
          lessons: [],
        },
      ],
      keyDates: [],
      confidence: 1,
      warnings: [],
    };
    const warnings = normalizeInPlace(parsed);
    expect(warnings.some((w) => w.code === "weeks_overlapping")).toBe(true);
    // Week 1 endDate should now be one day before week 2 startDate.
    expect(new Date(parsed.weeks[0].endDate!).getTime()).toBeLessThan(
      new Date(parsed.weeks[1].startDate!).getTime()
    );
  });

  it("sorts keyDates by date ascending", () => {
    const parsed: ParsedSyllabus = {
      termStartDate: null,
      termEndDate: null,
      title: null,
      weeks: [
        { weekNumber: 1, startDate: "2026-09-14", endDate: "2026-09-20", title: null, theme: null, isBreak: false, lessons: [] },
      ],
      keyDates: [
        { type: "FINAL", title: "Final", description: null, date: "2026-12-18", endDate: null },
        { type: "MIDTERM", title: "Midterm", description: null, date: "2026-10-28", endDate: null },
      ],
      confidence: 1,
      warnings: [],
    };
    normalizeInPlace(parsed);
    expect(parsed.keyDates[0].title).toBe("Midterm");
    expect(parsed.keyDates[1].title).toBe("Final");
  });
});
