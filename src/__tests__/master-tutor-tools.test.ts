import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentContext } from "@/lib/agents/types";

vi.mock("@/lib/db", () => ({
  db: {
    syllabus: { findFirst: vi.fn() },
    assignment: { findMany: vi.fn() },
    syllabusKeyDate: { findMany: vi.fn() },
    assignmentSubmission: { findMany: vi.fn() },
    assessmentAttempt: { findMany: vi.fn() },
    conceptMastery: { findMany: vi.fn() },
    learningEvent: { findMany: vi.fn() },
    attemptResponse: { findMany: vi.fn() },
  },
}));

import { db } from "@/lib/db";
import { getUpcomingWorkTool } from "@/lib/agents/tools/get_upcoming_work";
import { getRecentAssessmentAttemptsTool } from "@/lib/agents/tools/get_recent_assessment_attempts";
import { getRecentStrugglesTool } from "@/lib/agents/tools/get_recent_struggles";

const ctx: AgentContext = {
  studentId: "student-1",
  courseId: "course-1",
  universityId: "u-1",
};

const ctxNoCourse: AgentContext = {
  studentId: "student-1",
  courseId: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.resetAllMocks();
});

// ─── get_upcoming_work ──────────────────────────────────────────

describe("get_upcoming_work", () => {
  it("returns no_course_in_context when courseId is null", async () => {
    const result = (await getUpcomingWorkTool.execute({}, ctxNoCourse)) as {
      error?: string;
    };
    expect(result.error).toBe("no_course_in_context");
  });

  it("merges assignments + key dates into a single sorted timeline", async () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const inFiveDays = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    const inThreeDays = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);

    (db.syllabus.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: "syllabus-1",
    });
    (db.assignment.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        id: "a1",
        title: "Problem set 3",
        dueAt: inFiveDays,
        mode: "INDIVIDUAL",
        chatEnabled: true,
      },
      {
        id: "a2",
        title: "Reading reflection",
        dueAt: tomorrow,
        mode: "INDIVIDUAL",
        chatEnabled: true,
      },
    ]);
    (db.syllabusKeyDate.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        id: "k1",
        type: "MIDTERM",
        title: "Midterm 1",
        date: inThreeDays,
        gradeWeight: 0.25,
        weightDisplay: "25%",
        estimatedHours: 4,
      },
    ]);
    (db.assignmentSubmission.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { assignmentId: "a2", status: "SUBMITTED", submittedAt: tomorrow },
    ]);

    const result = (await getUpcomingWorkTool.execute({ days: 14 }, ctx)) as {
      windowDays: number;
      items: Array<{ kind: string; id: string; due: string; submission?: unknown; gradeWeight?: number }>;
    };

    expect(result.windowDays).toBe(14);
    expect(result.items).toHaveLength(3);
    // Sorted ascending by due date.
    expect(result.items[0].id).toBe("a2"); // tomorrow
    expect(result.items[1].id).toBe("k1"); // +3 days
    expect(result.items[2].id).toBe("a1"); // +5 days
    // Submission attached on the matching assignment, null on the un-submitted one.
    const a2 = result.items[0] as { submission: { status: string } | null };
    const a1 = result.items[2] as { submission: unknown };
    expect(a2.submission?.status).toBe("SUBMITTED");
    expect(a1.submission).toBeNull();
    // Key date carries grade weight through.
    const k1 = result.items[1] as { gradeWeight: number };
    expect(k1.gradeWeight).toBe(0.25);
  });

  it("handles courses without a syllabus by returning only assignments", async () => {
    (db.syllabus.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (db.assignment.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (db.syllabusKeyDate.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (db.assignmentSubmission.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    const result = (await getUpcomingWorkTool.execute({}, ctx)) as { items: unknown[] };
    expect(result.items).toEqual([]);
    // Confirms we didn't try to query key dates without a syllabus.
    expect(db.syllabusKeyDate.findMany).not.toHaveBeenCalled();
  });
});

// ─── get_recent_assessment_attempts ─────────────────────────────

describe("get_recent_assessment_attempts", () => {
  it("returns no_course_in_context when courseId is null", async () => {
    const result = (await getRecentAssessmentAttemptsTool.execute({}, ctxNoCourse)) as {
      error?: string;
    };
    expect(result.error).toBe("no_course_in_context");
  });

  it("trims long question prompts to a 200-char preview", async () => {
    const longPrompt = "x".repeat(400);
    (db.assessmentAttempt.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        id: "att-1",
        status: "SUBMITTED",
        attemptType: "ORIGINAL",
        startedAt: new Date(),
        submittedAt: new Date(),
        totalScore: 8,
        maxPossible: 10,
        percentage: 80,
        duration: 600,
        assessment: { id: "as-1", title: "Quiz 1", type: "QUIZ" },
        responses: [
          {
            id: "r1",
            questionId: "q1",
            isCorrect: false,
            timeSpent: 30,
            confidence: "MEDIUM",
            errorType: null,
            errorTag: null,
            awardedPoints: 0,
            question: { prompt: longPrompt, points: 2, difficulty: "MEDIUM" },
          },
        ],
      },
    ]);

    const result = (await getRecentAssessmentAttemptsTool.execute({}, ctx)) as {
      attempts: Array<{ responses: Array<{ promptPreview: string }> }>;
    };
    const preview = result.attempts[0].responses[0].promptPreview;
    expect(preview.length).toBeLessThanOrEqual(200);
    expect(preview.endsWith("…")).toBe(true);
  });

  it("excludes IN_PROGRESS attempts via the where clause", async () => {
    (db.assessmentAttempt.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    await getRecentAssessmentAttemptsTool.execute({}, ctx);
    const call = (db.assessmentAttempt.findMany as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(call.where.status).toEqual({ in: ["SUBMITTED", "GRADED", "REVIEWED"] });
  });
});

// ─── get_recent_struggles ───────────────────────────────────────

describe("get_recent_struggles", () => {
  it("returns no_course_in_context when courseId is null", async () => {
    const result = (await getRecentStrugglesTool.execute({}, ctxNoCourse)) as {
      error?: string;
    };
    expect(result.error).toBe("no_course_in_context");
  });

  it("returns weak concepts, recent struggle events, and tagged mistakes", async () => {
    (db.conceptMastery.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        conceptId: "c1",
        score: 35,
        updatedAt: new Date(),
        concept: { name: "Big-O notation" },
      },
    ]);
    (db.learningEvent.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        type: "SESSION_ABANDONED",
        conceptId: "c1",
        topicId: null,
        createdAt: new Date(),
      },
    ]);
    (db.attemptResponse.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        errorType: "PROCEDURAL",
        errorTag: "off-by-one",
        attempt: {
          submittedAt: new Date(),
          assessment: { id: "as-1", title: "Quiz 1" },
        },
      },
    ]);

    const result = (await getRecentStrugglesTool.execute({}, ctx)) as {
      weakInProgressConcepts: Array<{ name: string }>;
      recentEvents: Array<{ type: string }>;
      recentMistakes: Array<{ errorTag: string }>;
    };
    expect(result.weakInProgressConcepts[0].name).toBe("Big-O notation");
    expect(result.recentEvents[0].type).toBe("SESSION_ABANDONED");
    expect(result.recentMistakes[0].errorTag).toBe("off-by-one");
  });

  it("filters concept-mastery query to BEGINNING/DEVELOPING + score < 60", async () => {
    (db.conceptMastery.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (db.learningEvent.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    (db.attemptResponse.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    await getRecentStrugglesTool.execute({}, ctx);
    const call = (db.conceptMastery.findMany as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(call.where.level).toEqual({ in: ["BEGINNING", "DEVELOPING"] });
    expect(call.where.score).toEqual({ lt: 60 });
  });
});
