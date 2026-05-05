import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/services/materials", () => ({
  isAllowedMimeType: () => true,
  isAllowedFileSize: () => true,
  processMaterial: vi.fn(),
}));
vi.mock("@/lib/storage", () => ({
  getStorage: () => ({
    save: vi.fn(),
    delete: vi.fn(),
    getSignedUrl: vi.fn().mockResolvedValue("http://signed.example/file"),
  }),
}));
vi.mock("@/lib/services/event-bus", () => ({}));
vi.mock("@google-cloud/pubsub", () => ({}));

vi.mock("@/lib/db", () => ({
  db: {
    assignmentSubmission: { findUnique: vi.fn() },
    materialChunk: { findMany: vi.fn() },
    $transaction: vi.fn(),
    assessment: { create: vi.fn(), update: vi.fn() },
    question: { create: vi.fn() },
  },
}));

const mockGenerate = vi.fn();
vi.mock("@/lib/ai/provider", () => ({
  getAIProvider: () => ({
    generateText: mockGenerate,
  }),
}));

import { generateQuizFromSubmission } from "@/lib/services/assignment-quiz";
import { AssignmentError } from "@/lib/services/assignments";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("generateQuizFromSubmission", () => {
  function setupReadySubmission() {
    return {
      id: "sub1",
      assignment: {
        id: "a1",
        title: "Hackathon",
        courseId: "c1",
        course: { professorId: "prof" },
      },
      group: { id: "g1", name: "Team Falcon" },
      submitter: { id: "s1", name: "Alice" },
      files: [
        {
          id: "f1",
          materialId: "m1",
          material: { id: "m1", title: "Slides", processingStatus: "READY" },
        },
      ],
    };
  }

  it("rejects when caller is not course professor", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.assignmentSubmission.findUnique).mockResolvedValue({
      ...setupReadySubmission(),
      assignment: { ...setupReadySubmission().assignment, course: { professorId: "OTHER" } },
    } as never);
    await expect(
      generateQuizFromSubmission("sub1", "prof")
    ).rejects.toBeInstanceOf(AssignmentError);
  });

  it("rejects when submission has no files", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.assignmentSubmission.findUnique).mockResolvedValue({
      ...setupReadySubmission(),
      files: [],
    } as never);
    await expect(
      generateQuizFromSubmission("sub1", "prof")
    ).rejects.toBeInstanceOf(AssignmentError);
  });

  it("rejects when files are still processing", async () => {
    const { db } = await import("@/lib/db");
    const sub = setupReadySubmission();
    sub.files[0].material.processingStatus = "PROCESSING";
    vi.mocked(db.assignmentSubmission.findUnique).mockResolvedValue(sub as never);
    await expect(
      generateQuizFromSubmission("sub1", "prof")
    ).rejects.toBeInstanceOf(AssignmentError);
  });

  it("creates an assessment with 3 MCQs + 2 fixed LONG_ANSWER questions", async () => {
    const { db } = await import("@/lib/db");
    vi.mocked(db.assignmentSubmission.findUnique).mockResolvedValue(
      setupReadySubmission() as never
    );
    vi.mocked(db.materialChunk.findMany).mockResolvedValue(
      Array.from({ length: 4 }, (_, i) => ({
        text:
          "Cybersecurity is the practice of protecting systems, networks, and programs from digital attacks. ".repeat(
            5
          ) + ` Chunk ${i}.`,
      })) as never
    );
    mockGenerate.mockResolvedValue(
      JSON.stringify({
        questions: [
          {
            prompt: "Q1",
            options: ["A", "B", "C", "D"],
            correctIndex: 0,
            explanation: "because A",
          },
          {
            prompt: "Q2",
            options: ["A", "B", "C", "D"],
            correctIndex: 1,
            explanation: "because B",
          },
          {
            prompt: "Q3",
            options: ["A", "B", "C", "D"],
            correctIndex: 2,
            explanation: "because C",
          },
        ],
      })
    );

    const createdAssessments: unknown[] = [];
    const createdQuestions: { type: string; prompt: string }[] = [];

    // $transaction passes a tx that mirrors the db API for our usage.
    vi.mocked(db.$transaction).mockImplementation(async (fn) => {
      const tx = {
        assessment: {
          create: vi.fn().mockImplementation(async (args) => {
            const created = { id: "asmt-new", ...(args as { data: unknown }).data };
            createdAssessments.push(created);
            return created;
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        question: {
          create: vi.fn().mockImplementation(async (args) => {
            const data = (args as { data: { type: string; prompt: string } }).data;
            createdQuestions.push({ type: data.type, prompt: data.prompt });
            return { id: "qid", ...data };
          }),
        },
      };
      // @ts-expect-error - test-only transaction shim
      return fn(tx);
    });

    const result = await generateQuizFromSubmission("sub1", "prof");
    expect(result.assessmentId).toBe("asmt-new");

    // Should have created exactly 5 questions: 3 MCQ + 2 LONG_ANSWER
    expect(createdQuestions).toHaveLength(5);
    expect(createdQuestions.filter((q) => q.type === "MULTIPLE_CHOICE")).toHaveLength(
      3
    );
    expect(createdQuestions.filter((q) => q.type === "LONG_ANSWER")).toHaveLength(2);

    // The two long-answer questions are the fixed hackathon questions.
    const oeqPrompts = createdQuestions
      .filter((q) => q.type === "LONG_ANSWER")
      .map((q) => q.prompt);
    expect(oeqPrompts.some((p) => p.includes("Cybersecurity"))).toBe(true);
    expect(
      oeqPrompts.some((p) => p.includes("real-world application"))
    ).toBe(true);

    // The created assessment should be DRAFT, link back to the submission,
    // and be a QUIZ.
    const assessment = createdAssessments[0] as Record<string, unknown>;
    expect(assessment.status).toBe("DRAFT");
    expect(assessment.type).toBe("QUIZ");
    expect(assessment.assignmentSubmissionId).toBe("sub1");
  });
});
