import { describe, it, expect } from "vitest";
import { COURSE_TEMPLATES } from "@/lib/course-templates";

describe("Course templates", () => {
  it("has at least 3 templates", () => {
    expect(COURSE_TEMPLATES.length).toBeGreaterThanOrEqual(3);
  });

  it("each template has a unique id", () => {
    const ids = COURSE_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("each template has required fields", () => {
    for (const template of COURSE_TEMPLATES) {
      expect(template.id).toBeTruthy();
      expect(template.name).toBeTruthy();
      expect(template.description).toBeTruthy();
      expect(template.subject).toBeTruthy();
      expect(template.topics.length).toBeGreaterThan(0);
      expect(template.concepts.length).toBeGreaterThan(0);
      expect(template.chapters.length).toBeGreaterThan(0);
    }
  });

  it("topics have correct sort orders", () => {
    for (const template of COURSE_TEMPLATES) {
      const orders = template.topics.map((t) => t.sortOrder);
      const sorted = [...orders].sort((a, b) => a - b);
      expect(orders).toEqual(sorted);
    }
  });

  it("chapters have sequential numbers", () => {
    for (const template of COURSE_TEMPLATES) {
      const numbers = template.chapters.map((c) => c.number);
      for (let i = 1; i < numbers.length; i++) {
        expect(numbers[i]).toBeGreaterThan(numbers[i - 1]);
      }
    }
  });

  it("Intro CS template has expected structure", () => {
    const cs = COURSE_TEMPLATES.find((t) => t.id === "intro-cs");
    expect(cs).toBeDefined();
    expect(cs!.subject).toBe("Computer Science");
    expect(cs!.topics.some((t) => t.name.includes("Algorithms"))).toBe(true);
    expect(cs!.concepts.some((c) => c.name.includes("Big O"))).toBe(true);
  });
});
