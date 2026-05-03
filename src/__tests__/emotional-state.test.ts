import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("@/lib/db", () => ({
  db: {
    studentFocusEvent: { findMany: vi.fn() },
    studySession: { findFirst: vi.fn() },
  },
}));

import { db } from "@/lib/db";
import { getEmotionalState } from "@/lib/services/emotional-state";

const focusFindMany = db.studentFocusEvent.findMany as ReturnType<
  typeof vi.fn
>;
const sessionFindFirst = db.studySession.findFirst as ReturnType<typeof vi.fn>;

const STUDENT_ID = "student-1";

beforeEach(() => {
  focusFindMany.mockReset();
  sessionFindFirst.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("getEmotionalState — anxiety branch", () => {
  it("returns null when there are no short tab_blur events", async () => {
    focusFindMany.mockResolvedValueOnce([]);
    // Discouragement branch then runs and finds no session.
    sessionFindFirst.mockResolvedValueOnce(null);

    const result = await getEmotionalState(STUDENT_ID);
    expect(result.state).toBeNull();
  });

  it("returns null when only 2 short blurs are present (below threshold)", async () => {
    focusFindMany.mockResolvedValueOnce([
      { eventType: "tab_blur", durationMs: 5000 },
      { eventType: "tab_blur", durationMs: 12000 },
    ]);
    sessionFindFirst.mockResolvedValueOnce(null);

    const result = await getEmotionalState(STUDENT_ID);
    expect(result.state).toBeNull();
  });

  it("fires anxiety on 3+ short blurs and routes to active session when present", async () => {
    focusFindMany.mockResolvedValueOnce([
      { eventType: "tab_blur", durationMs: 4000 },
      { eventType: "tab_blur", durationMs: 9000 },
      { eventType: "tab_blur", durationMs: 14000 },
    ]);
    sessionFindFirst.mockResolvedValueOnce({
      id: "session-x",
      courseId: "course-1",
      topicName: "Concept A",
    });

    const result = await getEmotionalState(STUDENT_ID);
    expect(result.state).toBe("anxiety");
    if (result.state === "anxiety") {
      expect(result.blurCount).toBe(3);
      expect(result.sessionId).toBe("session-x");
      expect(result.courseId).toBe("course-1");
      expect(result.topicName).toBe("Concept A");
    }
  });

  it("fires anxiety even without an active session (session/course/topic null)", async () => {
    focusFindMany.mockResolvedValueOnce([
      { eventType: "tab_blur", durationMs: 4000 },
      { eventType: "tab_blur", durationMs: 9000 },
      { eventType: "tab_blur", durationMs: 14000 },
    ]);
    sessionFindFirst.mockResolvedValueOnce(null);

    const result = await getEmotionalState(STUDENT_ID);
    expect(result.state).toBe("anxiety");
    if (result.state === "anxiety") {
      expect(result.sessionId).toBeNull();
      expect(result.courseId).toBeNull();
      expect(result.topicName).toBeNull();
    }
  });

  it("falls back to discouragement detection when anxiety doesn't fire", async () => {
    // Anxiety detector finds nothing
    focusFindMany.mockResolvedValueOnce([]);
    // Discouragement query finds a session with a 4-wrong streak +
    // dropping confidence (sortOrder DESC so questions come back
    // newest-first; the service reverses to chronological).
    sessionFindFirst.mockResolvedValueOnce({
      id: "session-y",
      courseId: "course-2",
      topicName: "Concept B",
      questions: [
        { isCorrect: false, confidenceBefore: 1 }, // newest
        { isCorrect: false, confidenceBefore: 2 },
        { isCorrect: false, confidenceBefore: 3 },
        { isCorrect: false, confidenceBefore: 4 },
        { isCorrect: true, confidenceBefore: 4 },
        { isCorrect: true, confidenceBefore: 4 }, // oldest in window
      ],
    });

    const result = await getEmotionalState(STUDENT_ID);
    expect(result.state).toBe("discouragement");
    if (result.state === "discouragement") {
      expect(result.wrongStreak).toBe(4);
      // First confidence in the streak (chronologically) was 4,
      // last was 1 — delta = 1 - 4 = -3.
      expect(result.confidenceDelta).toBe(-3);
      expect(result.sessionId).toBe("session-y");
    }
  });

  it("anxiety wins over discouragement when both signals are present", async () => {
    // 3+ short blurs → anxiety fires
    focusFindMany.mockResolvedValueOnce([
      { eventType: "tab_blur", durationMs: 4000 },
      { eventType: "tab_blur", durationMs: 9000 },
      { eventType: "tab_blur", durationMs: 14000 },
    ]);
    // Active session for routing
    sessionFindFirst.mockResolvedValueOnce({
      id: "session-x",
      courseId: "course-1",
      topicName: "Concept A",
    });

    const result = await getEmotionalState(STUDENT_ID);
    expect(result.state).toBe("anxiety");
    // Discouragement findFirst should NOT have been called — anxiety
    // returned early.
    expect(sessionFindFirst).toHaveBeenCalledTimes(1);
  });
});
