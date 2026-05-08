import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => {
  class MockNextResponse extends Response {
    static json(body: unknown, init?: ResponseInit) {
      return new MockNextResponse(JSON.stringify(body), {
        ...init,
        headers: { "Content-Type": "application/json", ...init?.headers },
      });
    }
  }
  return { NextResponse: MockNextResponse };
});

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    enrollment: { findUnique: vi.fn() },
    concept: { findUnique: vi.fn() },
    material: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/ai/provider", () => ({
  getAIProvider: vi.fn(),
}));

vi.mock("@/lib/services/retrieval", () => ({
  retrieveChunks: vi.fn(),
  buildSourceContext: vi.fn(() => ""),
}));

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getAIProvider } from "@/lib/ai/provider";
import { retrieveChunks } from "@/lib/services/retrieval";

import { POST as quizPOST } from "@/app/api/student/tutor/[courseId]/quiz/route";
import { POST as explainPOST } from "@/app/api/student/tutor/[courseId]/explain/route";
import { POST as guidePOST } from "@/app/api/student/tutor/[courseId]/guide/route";

const authMock = auth as unknown as ReturnType<typeof vi.fn>;
const enrollmentFindUnique = db.enrollment.findUnique as ReturnType<typeof vi.fn>;
const conceptFindUnique = db.concept.findUnique as ReturnType<typeof vi.fn>;
const materialFindMany = db.material.findMany as ReturnType<typeof vi.fn>;
const getAIProviderMock = getAIProvider as unknown as ReturnType<typeof vi.fn>;
const retrieveChunksMock = retrieveChunks as ReturnType<typeof vi.fn>;

const COURSE_ID = "course-1";
const CONCEPT_ID = "concept-1";
const STUDENT_ID = "student-1";

function makeReq(body: unknown): Request {
  return new Request("https://test.local/api/student/tutor/x/y", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const ctx = { params: Promise.resolve({ courseId: COURSE_ID }) };

beforeEach(() => {
  authMock.mockReset();
  enrollmentFindUnique.mockReset();
  conceptFindUnique.mockReset();
  materialFindMany.mockReset();
  getAIProviderMock.mockReset();
  retrieveChunksMock.mockReset();
  // Default happy auth + enrollment + concept; tests override per case.
  authMock.mockResolvedValue({ user: { id: STUDENT_ID } });
  enrollmentFindUnique.mockResolvedValue({ courseId: COURSE_ID });
  conceptFindUnique.mockResolvedValue({
    id: CONCEPT_ID,
    name: "Linked Lists",
    courseId: COURSE_ID,
  });
  materialFindMany.mockResolvedValue([]);
  retrieveChunksMock.mockResolvedValue([]);
});

afterEach(() => {
  vi.clearAllMocks();
});

// ─── Quiz route ─────────────────────────────────────────────────

describe("POST /api/student/tutor/[courseId]/quiz", () => {
  function mockGen(qs: Array<{ prompt: string; options: string[]; correctIndex: number }>) {
    getAIProviderMock.mockReturnValue({
      generatePracticeQuestions: vi.fn(async () =>
        qs.map((q) => ({
          prompt: q.prompt,
          options: q.options,
          answerKey: { correctIndex: q.correctIndex },
        })),
      ),
    });
  }

  it("returns 401 when unauthenticated", async () => {
    authMock.mockResolvedValueOnce(null);
    const res = await quizPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(401);
  });

  it("returns 400 when conceptId is missing", async () => {
    const res = await quizPOST(makeReq({}), ctx);
    expect(res.status).toBe(400);
  });

  it("returns 403 when student is not enrolled", async () => {
    enrollmentFindUnique.mockResolvedValueOnce(null);
    const res = await quizPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(403);
  });

  it("returns 404 when concept belongs to a different course", async () => {
    conceptFindUnique.mockResolvedValueOnce({
      id: CONCEPT_ID,
      name: "Linked Lists",
      courseId: "other-course",
    });
    const res = await quizPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(404);
  });

  it("returns 5 questions on the happy path", async () => {
    mockGen(
      Array.from({ length: 5 }, (_, i) => ({
        prompt: `Q${i + 1}?`,
        options: ["A", "B", "C", "D"],
        correctIndex: i % 4,
      })),
    );
    const res = await quizPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      conceptName: string;
      questions: Array<{ id: string; prompt: string; options: string[]; correctIndex: number }>;
    };
    expect(body.conceptName).toBe("Linked Lists");
    expect(body.questions).toHaveLength(5);
    expect(body.questions[0].options).toHaveLength(4);
    expect(typeof body.questions[0].correctIndex).toBe("number");
  });

  it("filters out questions with fewer than 2 options", async () => {
    mockGen([
      { prompt: "Good", options: ["A", "B", "C", "D"], correctIndex: 0 },
      { prompt: "Bad", options: ["A"], correctIndex: 0 },
    ]);
    const res = await quizPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    const body = (await res.json()) as { questions: unknown[] };
    expect(body.questions).toHaveLength(1);
  });

  it("returns 502 when generation produces zero usable questions", async () => {
    mockGen([{ prompt: "Bad", options: ["A"], correctIndex: 0 }]);
    const res = await quizPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(502);
  });
});

// ─── Explain route ──────────────────────────────────────────────

describe("POST /api/student/tutor/[courseId]/explain", () => {
  function mockGen(json: unknown) {
    getAIProviderMock.mockReturnValue({
      generateText: vi.fn(async () => JSON.stringify(json)),
    });
  }

  it("returns 401 when unauthenticated", async () => {
    authMock.mockResolvedValueOnce(null);
    const res = await explainPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(401);
  });

  it("returns 400 when conceptId is missing", async () => {
    const res = await explainPOST(makeReq({}), ctx);
    expect(res.status).toBe(400);
  });

  it("returns 403 when student is not enrolled", async () => {
    enrollmentFindUnique.mockResolvedValueOnce(null);
    const res = await explainPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(403);
  });

  it("returns 404 when concept belongs to a different course", async () => {
    conceptFindUnique.mockResolvedValueOnce({
      id: CONCEPT_ID,
      name: "Linked Lists",
      courseId: "other-course",
    });
    const res = await explainPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(404);
  });

  it("returns the structured payload on the happy path", async () => {
    mockGen({
      oneLine: "A linear sequence of nodes connected by pointers.",
      whyItMatters: "Linked lists are the foundation for many ADTs.",
      keyIdeas: [
        { heading: "Node anatomy", explanation: "Each node holds a value and a next pointer." },
        { heading: "Traversal", explanation: "Walk from head, following each next." },
      ],
      example: "Inserting at head is O(1); searching is O(n).",
    });
    const res = await explainPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      conceptName: string;
      oneLine: string;
      keyIdeas: Array<{ heading: string; explanation: string }>;
      example: string;
      citations: unknown[];
    };
    expect(body.conceptName).toBe("Linked Lists");
    expect(body.oneLine).toContain("linear sequence");
    expect(body.keyIdeas).toHaveLength(2);
    expect(body.example).toContain("O(1)");
    expect(Array.isArray(body.citations)).toBe(true);
  });

  it("returns 502 when the AI returns non-JSON", async () => {
    getAIProviderMock.mockReturnValue({
      generateText: vi.fn(async () => "not actually json"),
    });
    const res = await explainPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(502);
  });

  it("returns 502 when the AI provider returns null", async () => {
    getAIProviderMock.mockReturnValue({
      generateText: vi.fn(async () => null),
    });
    const res = await explainPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(502);
  });

  it("filters out keyIdeas missing heading or explanation", async () => {
    mockGen({
      oneLine: "x",
      whyItMatters: "y",
      keyIdeas: [
        { heading: "Good", explanation: "Has both" },
        { heading: "", explanation: "Missing heading" },
        { heading: "Missing explanation", explanation: "" },
      ],
      example: "z",
    });
    const res = await explainPOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    const body = (await res.json()) as { keyIdeas: Array<{ heading: string }> };
    expect(body.keyIdeas).toHaveLength(1);
    expect(body.keyIdeas[0].heading).toBe("Good");
  });
});

// ─── Guide route ────────────────────────────────────────────────

describe("POST /api/student/tutor/[courseId]/guide", () => {
  function mockGen(json: unknown) {
    getAIProviderMock.mockReturnValue({
      generateText: vi.fn(async () => JSON.stringify(json)),
    });
  }

  it("returns 401 when unauthenticated", async () => {
    authMock.mockResolvedValueOnce(null);
    const res = await guidePOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(401);
  });

  it("returns 400 when conceptId is missing", async () => {
    const res = await guidePOST(makeReq({}), ctx);
    expect(res.status).toBe(400);
  });

  it("returns 403 when student is not enrolled", async () => {
    enrollmentFindUnique.mockResolvedValueOnce(null);
    const res = await guidePOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(403);
  });

  it("returns 404 when concept belongs to a different course", async () => {
    conceptFindUnique.mockResolvedValueOnce({
      id: CONCEPT_ID,
      name: "Linked Lists",
      courseId: "other-course",
    });
    const res = await guidePOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(404);
  });

  it("returns the structured guide on the happy path", async () => {
    mockGen({
      title: "Linked Lists — Study Guide",
      summary: "A doubly-linked list is...",
      sections: [
        { heading: "Node anatomy", body: "Each node has two pointers." },
        { heading: "Traversal", body: "Walk via next or prev." },
        { heading: "Insertion", body: "Splice in by rewiring four pointers." },
      ],
      pitfalls: ["Forgetting to update prev when removing"],
      selfCheck: ["Why is insertion O(1) at the head?"],
    });
    const res = await guidePOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      conceptName: string;
      title: string;
      sections: Array<{ heading: string; body: string }>;
      pitfalls: string[];
      selfCheck: string[];
      citations: unknown[];
    };
    expect(body.conceptName).toBe("Linked Lists");
    expect(body.title).toContain("Study Guide");
    expect(body.sections).toHaveLength(3);
    expect(body.pitfalls).toHaveLength(1);
    expect(body.selfCheck).toHaveLength(1);
  });

  it("returns 502 when generation fails", async () => {
    getAIProviderMock.mockReturnValue({
      generateText: vi.fn(async () => null),
    });
    const res = await guidePOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    expect(res.status).toBe(502);
  });

  it("falls back to the concept name when title is empty", async () => {
    mockGen({
      title: "",
      summary: "x",
      sections: [{ heading: "h", body: "b" }],
      pitfalls: [],
      selfCheck: [],
    });
    const res = await guidePOST(makeReq({ conceptId: CONCEPT_ID }), ctx);
    const body = (await res.json()) as { title: string };
    expect(body.title).toContain("Linked Lists");
  });
});
