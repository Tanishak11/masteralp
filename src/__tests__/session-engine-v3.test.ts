import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  db: {
    studySession: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    sessionQuestion: {
      findFirst: vi.fn(),
      count: vi.fn(),
    },
    concept: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/services/v3-block-questions", () => ({
  ensureBlockQuestionsV3: vi.fn(),
}));

vi.mock("@/lib/services/notebook-distillation", () => ({
  distillSessionToNotebook: vi.fn(),
}));

vi.mock("@/lib/services/session-engine", () => ({
  answerQuestion: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

import { db } from "@/lib/db";
import { ensureBlockQuestionsV3 } from "@/lib/services/v3-block-questions";
import {
  getSessionStateV3,
  startSessionV3,
  SessionForbiddenError,
  SessionGenerationError,
  SessionNotFoundError,
  SessionVersionMismatchError,
} from "@/lib/services/session-engine-v3";

const sessionCreate = db.studySession.create as ReturnType<typeof vi.fn>;
const sessionFindUnique = db.studySession.findUnique as ReturnType<typeof vi.fn>;
const sessionFindFirst = db.studySession.findFirst as ReturnType<typeof vi.fn>;
const sessionUpdate = db.studySession.update as ReturnType<typeof vi.fn>;
const sessionQuestionFindFirst = db.sessionQuestion.findFirst as ReturnType<typeof vi.fn>;
const conceptFindUnique = db.concept.findUnique as ReturnType<typeof vi.fn>;
const ensureBlockQuestionsMock = ensureBlockQuestionsV3 as ReturnType<typeof vi.fn>;

const STUDENT_ID = "student-1";
const COURSE_ID = "course-1";
const SESSION_ID = "session-1";

beforeEach(() => {
  vi.clearAllMocks();
  // Default: idempotency check finds nothing (fresh session each call).
  sessionFindFirst.mockResolvedValue(null);
  // Default concept lookup returns nothing — exercises the topicName fallback.
  conceptFindUnique.mockResolvedValue(null);
  // Default questionFindFirst returns no current question.
  sessionQuestionFindFirst.mockResolvedValue(null);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("startSessionV3 — error handling", () => {
  it("throws SessionGenerationError when anchor block generation fails twice and marks session ABANDONED", async () => {
    sessionCreate.mockResolvedValue({
      id: SESSION_ID,
      topicName: "Derivatives",
      status: "ACTIVE",
    });
    // Both retry attempts fail.
    ensureBlockQuestionsMock.mockRejectedValue(new Error("LLM timeout"));
    sessionUpdate.mockResolvedValue({});

    await expect(
      startSessionV3(STUDENT_ID, COURSE_ID, {
        action: {
          conceptId: "c-1",
          topicName: "Derivatives",
          estimatedMinutes: 25,
          questionCount: 9,
        },
      }),
    ).rejects.toBeInstanceOf(SessionGenerationError);

    // Both attempts should have happened.
    expect(ensureBlockQuestionsMock).toHaveBeenCalledTimes(2);
    // Failed session marked ABANDONED so retries spawn a fresh row.
    expect(sessionUpdate).toHaveBeenCalledWith({
      where: { id: SESSION_ID },
      data: { status: "ABANDONED" },
    });
  });

  it("succeeds after one transient failure (retry-with-backoff absorbs it)", async () => {
    sessionCreate.mockResolvedValue({
      id: SESSION_ID,
      topicName: "Derivatives",
      status: "ACTIVE",
    });
    ensureBlockQuestionsMock
      .mockRejectedValueOnce(new Error("transient"))
      .mockResolvedValueOnce(undefined);
    // After successful generation, getSessionStateV3 reads the row.
    sessionFindUnique.mockResolvedValue({
      id: SESSION_ID,
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      topicName: "Derivatives",
      status: "ACTIVE",
      sessionVersion: 3,
      metadata: {
        blockSequence: ["anchor", "teach_back", "review", "rest", "stretch", "reflection"],
        estimatedMinutes: 25,
        questionCount: 9,
        reviewConceptIds: [],
      },
      conceptId: "c-1",
      consecutiveWrong: 0,
      questions: [],
    });
    sessionQuestionFindFirst.mockResolvedValue({
      id: "q-1",
      questionText: "What is the derivative of x²?",
      questionType: "MULTIPLE_CHOICE",
      options: ["x", "2x", "x²", "2"],
      difficulty: "EASY",
      sortOrder: 0,
      hint: null,
      sourceTopicName: null,
      phase: "LEARN",
      extendedType: null,
    });

    const state = await startSessionV3(STUDENT_ID, COURSE_ID, {
      action: {
        conceptId: "c-1",
        topicName: "Derivatives",
        estimatedMinutes: 25,
        questionCount: 9,
      },
    });

    expect(ensureBlockQuestionsMock).toHaveBeenCalledTimes(2);
    expect(state.sessionId).toBe(SESSION_ID);
    expect(state.currentQuestion?.id).toBe("q-1");
  });

  it("persists action params (estimatedMinutes/questionCount) to metadata on create", async () => {
    sessionCreate.mockResolvedValue({
      id: SESSION_ID,
      topicName: "Limits",
      status: "ACTIVE",
    });
    ensureBlockQuestionsMock.mockResolvedValue(undefined);
    sessionFindUnique.mockResolvedValue({
      id: SESSION_ID,
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      topicName: "Limits",
      status: "ACTIVE",
      sessionVersion: 3,
      metadata: null,
      conceptId: "c-2",
      consecutiveWrong: 0,
      questions: [],
    });

    await startSessionV3(STUDENT_ID, COURSE_ID, {
      action: {
        conceptId: "c-2",
        topicName: "Limits",
        estimatedMinutes: 15,
        questionCount: 3,
      },
    });

    const createCall = sessionCreate.mock.calls[0][0];
    expect(createCall.data.metadata).toMatchObject({
      estimatedMinutes: 15,
      questionCount: 3,
    });
  });
});

describe("getSessionStateV3 — typed errors", () => {
  it("throws SessionNotFoundError when row missing", async () => {
    sessionFindUnique.mockResolvedValue(null);
    await expect(getSessionStateV3(SESSION_ID, STUDENT_ID)).rejects.toBeInstanceOf(
      SessionNotFoundError,
    );
  });

  it("throws SessionForbiddenError when student does not own the session", async () => {
    sessionFindUnique.mockResolvedValue({
      id: SESSION_ID,
      studentId: "other-student",
      courseId: COURSE_ID,
      topicName: "Derivatives",
      status: "ACTIVE",
      sessionVersion: 3,
      metadata: null,
      conceptId: "c-1",
      consecutiveWrong: 0,
      questions: [],
    });
    await expect(getSessionStateV3(SESSION_ID, STUDENT_ID)).rejects.toBeInstanceOf(
      SessionForbiddenError,
    );
  });

  it("throws SessionVersionMismatchError for non-v3 sessions", async () => {
    sessionFindUnique.mockResolvedValue({
      id: SESSION_ID,
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      topicName: "Derivatives",
      status: "ACTIVE",
      sessionVersion: 2,
      metadata: null,
      conceptId: "c-1",
      consecutiveWrong: 0,
      questions: [],
    });
    await expect(getSessionStateV3(SESSION_ID, STUDENT_ID)).rejects.toBeInstanceOf(
      SessionVersionMismatchError,
    );
  });

  it("throws SessionGenerationError when self-heal regeneration fails", async () => {
    sessionFindUnique.mockResolvedValue({
      id: SESSION_ID,
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      topicName: "Derivatives",
      status: "ACTIVE",
      sessionVersion: 3,
      metadata: {
        blockSequence: ["anchor", "teach_back", "review", "rest", "stretch", "reflection"],
        estimatedMinutes: 25,
        questionCount: 9,
        reviewConceptIds: [],
      },
      conceptId: "c-1",
      consecutiveWrong: 0,
      questions: [],
    });
    // No current question, no answered questions → self-heal triggers
    sessionQuestionFindFirst.mockResolvedValue(null);
    ensureBlockQuestionsMock.mockRejectedValue(new Error("generation failed"));

    await expect(getSessionStateV3(SESSION_ID, STUDENT_ID)).rejects.toBeInstanceOf(
      SessionGenerationError,
    );
    expect(ensureBlockQuestionsMock).toHaveBeenCalledTimes(2); // 1 attempt + 1 retry
  });

  it("uses metadata.questionCount when present (not the hardcoded default of 9)", async () => {
    sessionFindUnique.mockResolvedValue({
      id: SESSION_ID,
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      topicName: "Derivatives",
      status: "ACTIVE",
      sessionVersion: 3,
      metadata: {
        blockSequence: ["anchor", "teach_back", "review", "rest", "stretch", "reflection"],
        estimatedMinutes: 35,
        questionCount: 12,
        reviewConceptIds: [],
      },
      conceptId: "c-1",
      consecutiveWrong: 0,
      questions: [],
    });
    sessionQuestionFindFirst.mockResolvedValue({
      id: "q-1",
      questionText: "Q",
      questionType: "MULTIPLE_CHOICE",
      options: ["a", "b"],
      difficulty: "EASY",
      sortOrder: 0,
      hint: null,
      sourceTopicName: null,
      phase: "LEARN",
      extendedType: null,
    });

    const state = await getSessionStateV3(SESSION_ID, STUDENT_ID);
    // Sum of doing-block question counts should track metadata.questionCount,
    // not fall back to the default 9. With questionCount: 12, the sequencer
    // produces 12 doing-block questions (vs. 9 with defaults).
    const totalDoing = state.blocks
      .filter((b) => b.kind === "anchor" || b.kind === "review" || b.kind === "stretch")
      .reduce((s, b) => s + b.questionCount, 0);
    expect(totalDoing).toBe(12);
  });

  it("falls back to defaults when metadata is missing (older sessions)", async () => {
    sessionFindUnique.mockResolvedValue({
      id: SESSION_ID,
      studentId: STUDENT_ID,
      courseId: COURSE_ID,
      topicName: "Derivatives",
      status: "ACTIVE",
      sessionVersion: 3,
      metadata: null, // older sessions have no metadata
      conceptId: "c-1",
      consecutiveWrong: 0,
      questions: [],
    });
    sessionQuestionFindFirst.mockResolvedValue({
      id: "q-1",
      questionText: "Q",
      questionType: "MULTIPLE_CHOICE",
      options: ["a", "b"],
      difficulty: "EASY",
      sortOrder: 0,
      hint: null,
      sourceTopicName: null,
      phase: "LEARN",
      extendedType: null,
    });

    const state = await getSessionStateV3(SESSION_ID, STUDENT_ID);
    // Default questionCount is 9 → 9 doing-block questions.
    const totalDoing = state.blocks
      .filter((b) => b.kind === "anchor" || b.kind === "review" || b.kind === "stretch")
      .reduce((s, b) => s + b.questionCount, 0);
    expect(totalDoing).toBe(9);
  });
});
