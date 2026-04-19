import { describe, it, expect } from "vitest";
import {
  getCurrentWeek,
  currentWeekBoost,
  CURRENT_WEEK_MULTIPLIER,
  EMPTY_CONTEXT,
  type SyllabusCurrentWeekContext,
} from "@/lib/services/syllabus-context";

function makeSyllabus() {
  return {
    id: "s1",
    termStartDate: new Date("2026-09-14"),
    termEndDate: new Date("2026-12-18"),
    timeZone: "America/Los_Angeles",
  };
}

function makeWeek(partial: {
  id: string;
  weekNumber: number;
  startDate: string;
  endDate: string;
  isBreak?: boolean;
}) {
  return {
    id: partial.id,
    syllabusId: "s1",
    weekNumber: partial.weekNumber,
    startDate: new Date(partial.startDate),
    endDate: new Date(partial.endDate),
    title: null,
    theme: null,
    isBreak: partial.isBreak ?? false,
    sortOrder: partial.weekNumber,
    notesMd: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe("getCurrentWeek", () => {
  const syllabus = makeSyllabus();
  const weeks = [
    makeWeek({ id: "w1", weekNumber: 1, startDate: "2026-09-14", endDate: "2026-09-20" }),
    makeWeek({ id: "w2", weekNumber: 2, startDate: "2026-09-21", endDate: "2026-09-27" }),
    makeWeek({ id: "w3", weekNumber: 3, startDate: "2026-09-28", endDate: "2026-10-04", isBreak: true }),
    makeWeek({ id: "w4", weekNumber: 4, startDate: "2026-10-05", endDate: "2026-10-11" }),
  ];

  it("returns before_term when now < termStartDate", () => {
    const result = getCurrentWeek(syllabus, weeks, new Date("2026-08-01"));
    expect(result.reason).toBe("before_term");
    expect(result.weekId).toBeNull();
  });

  it("returns after_term when now > termEndDate", () => {
    const result = getCurrentWeek(syllabus, weeks, new Date("2027-01-01"));
    expect(result.reason).toBe("after_term");
  });

  it("identifies the active week", () => {
    const result = getCurrentWeek(syllabus, weeks, new Date("2026-09-22"));
    expect(result.reason).toBe("active");
    expect(result.weekId).toBe("w2");
    expect(result.weekNumber).toBe(2);
  });

  it("returns on_break when the containing week is a break week", () => {
    const result = getCurrentWeek(syllabus, weeks, new Date("2026-10-01"));
    expect(result.reason).toBe("on_break");
    expect(result.weekNumber).toBe(3);
  });
});

describe("currentWeekBoost", () => {
  const activeCtx: SyllabusCurrentWeekContext = {
    isActive: true,
    currentWeekNumber: 3,
    currentWeekId: "w3",
    currentWeekConceptIds: new Set(["concept-a", "concept-b"]),
    currentWeekTopicIds: new Set(["topic-x"]),
    nearTermExamAssessmentIds: new Set(["assessment-1"]),
    upcomingDeliverableConceptIds: new Set(["deliverable-concept"]),
    upcomingDeliverableTopicIds: new Set(["deliverable-topic"]),
    reason: "active",
    couplingMode: "soft",
  };

  it("returns 1.3 when conceptId intersects current week", () => {
    expect(currentWeekBoost(activeCtx, { conceptId: "concept-a" })).toBe(CURRENT_WEEK_MULTIPLIER);
  });

  it("returns 1.3 when topicId intersects current week", () => {
    expect(currentWeekBoost(activeCtx, { topicId: "topic-x" })).toBe(CURRENT_WEEK_MULTIPLIER);
  });

  it("returns 1.0 when the candidate doesn't intersect", () => {
    expect(currentWeekBoost(activeCtx, { conceptId: "something-else" })).toBe(1.0);
    expect(currentWeekBoost(activeCtx, { topicId: "topic-y" })).toBe(1.0);
  });

  it("clamps to 1.0 when the candidate is linked to a near-term exam", () => {
    expect(
      currentWeekBoost(activeCtx, {
        conceptId: "concept-a",
        linkedAssessmentId: "assessment-1",
      })
    ).toBe(1.0);
  });

  it("returns 1.0 when the context is inactive", () => {
    expect(currentWeekBoost(EMPTY_CONTEXT, { conceptId: "concept-a" })).toBe(1.0);
  });

  it("returns 1.3 when conceptId intersects an upcoming deliverable", () => {
    expect(
      currentWeekBoost(activeCtx, { conceptId: "deliverable-concept" })
    ).toBe(CURRENT_WEEK_MULTIPLIER);
  });

  it("returns 1.3 when topicId intersects an upcoming deliverable", () => {
    expect(currentWeekBoost(activeCtx, { topicId: "deliverable-topic" })).toBe(
      CURRENT_WEEK_MULTIPLIER
    );
  });

  it("does NOT stack boosts — current-week + upcoming-deliverable still = 1.3", () => {
    // Concept hits both the current-week set AND the upcoming-deliverable set.
    const ctx = {
      ...activeCtx,
      currentWeekConceptIds: new Set(["concept-a", "deliverable-concept"]),
    };
    expect(currentWeekBoost(ctx, { conceptId: "deliverable-concept" })).toBe(
      CURRENT_WEEK_MULTIPLIER
    );
  });

  it("returns 1.0 when couplingMode is 'hard' or 'off' (soft-only boost)", () => {
    const hardCtx = { ...activeCtx, couplingMode: "hard" as const };
    expect(currentWeekBoost(hardCtx, { conceptId: "concept-a" })).toBe(1.0);
    const offCtx = { ...activeCtx, couplingMode: "off" as const };
    expect(currentWeekBoost(offCtx, { conceptId: "concept-a" })).toBe(1.0);
  });
});
