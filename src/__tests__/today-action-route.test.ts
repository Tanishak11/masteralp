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

vi.mock("@/lib/api-utils", () => ({
  requireAuth: vi.fn(async () => ({ userId: "student-1" })),
  isErrorResponse: () => false,
}));

vi.mock("@/lib/db", () => ({
  db: {
    studySession: { findFirst: vi.fn() },
    enrollment: { findFirst: vi.fn(), findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/services/preferences", () => ({
  getPreferences: vi.fn(),
}));

vi.mock("@/lib/agents/director/runner", () => ({
  getDirectorPlan: vi.fn(),
}));

import { db } from "@/lib/db";
import { getDirectorPlan } from "@/lib/agents/director/runner";
import { getPreferences } from "@/lib/services/preferences";

import { GET } from "@/app/api/student/today-action/route";

const sessionFindFirst = db.studySession.findFirst as ReturnType<typeof vi.fn>;
const enrollmentFindUnique = db.enrollment.findUnique as ReturnType<
  typeof vi.fn
>;
const prefsMock = getPreferences as ReturnType<typeof vi.fn>;
const directorMock = getDirectorPlan as ReturnType<typeof vi.fn>;

const COURSE_ID = "course-1";

function happyPathDefaults({
  estimatedMinutes,
  prefs,
}: {
  estimatedMinutes: number;
  prefs: Record<string, unknown>;
}) {
  prefsMock.mockResolvedValue(prefs);
  sessionFindFirst.mockResolvedValueOnce({ courseId: COURSE_ID });
  enrollmentFindUnique.mockResolvedValueOnce({
    courseId: COURSE_ID,
    course: { title: "BUS 284", universityId: "uni-1" },
  });
  directorMock.mockResolvedValueOnce({
    payload: {
      bestNextAction: {
        kind: "session",
        title: "Drill the chain rule",
        why: {
          summary: "Lowest-mastery exam-tested concept.",
          evidence: { confidencePct: 78 },
        },
        estimatedMinutes,
      },
    },
  });
}

beforeEach(() => {
  sessionFindFirst.mockReset();
  enrollmentFindUnique.mockReset();
  prefsMock.mockReset();
  directorMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/student/today-action — lightSessionsUntil cap", () => {
  it("returns the Tactician's estimatedMinutes unchanged when no pref is set", async () => {
    happyPathDefaults({ estimatedMinutes: 25, prefs: {} });

    const res = await GET(new Request("https://test.local/api/student/today-action"));
    const body = (await res.json()) as {
      hasAction: boolean;
      action: { estimatedMinutes: number };
      lightenedFor: string | null;
    };

    expect(body.hasAction).toBe(true);
    expect(body.action.estimatedMinutes).toBe(25);
    expect(body.lightenedFor).toBeNull();
  });

  it("caps estimatedMinutes to 8 when lightSessionsUntil is in the future and the plan exceeds the cap", async () => {
    const future = new Date(Date.now() + 4 * 86_400_000).toISOString();
    happyPathDefaults({
      estimatedMinutes: 25,
      prefs: { lightSessionsUntil: future },
    });

    const res = await GET(new Request("https://test.local/api/student/today-action"));
    const body = (await res.json()) as {
      action: { estimatedMinutes: number };
      lightenedFor: string | null;
    };

    expect(body.action.estimatedMinutes).toBe(8);
    expect(body.lightenedFor).toBe(future);
  });

  it("does NOT cap when the plan minutes are already under the cap", async () => {
    const future = new Date(Date.now() + 4 * 86_400_000).toISOString();
    happyPathDefaults({
      estimatedMinutes: 5,
      prefs: { lightSessionsUntil: future },
    });

    const res = await GET(new Request("https://test.local/api/student/today-action"));
    const body = (await res.json()) as {
      action: { estimatedMinutes: number };
      lightenedFor: string | null;
    };

    expect(body.action.estimatedMinutes).toBe(5);
    expect(body.lightenedFor).toBeNull();
  });

  it("ignores an expired lightSessionsUntil — full estimatedMinutes flows through", async () => {
    const past = new Date(Date.now() - 86_400_000).toISOString();
    happyPathDefaults({
      estimatedMinutes: 25,
      prefs: { lightSessionsUntil: past },
    });

    const res = await GET(new Request("https://test.local/api/student/today-action"));
    const body = (await res.json()) as {
      action: { estimatedMinutes: number };
      lightenedFor: string | null;
    };

    expect(body.action.estimatedMinutes).toBe(25);
    expect(body.lightenedFor).toBeNull();
  });

  it("pause guard wins over the cap — returns hasAction: false when paused", async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    prefsMock.mockResolvedValueOnce({
      pauseUntil: future,
      lightSessionsUntil: future,
    });

    const res = await GET(new Request("https://test.local/api/student/today-action"));
    const body = (await res.json()) as { hasAction: boolean; paused?: boolean };

    expect(body.hasAction).toBe(false);
    expect(body.paused).toBe(true);
    // Director plan must NOT have been invoked while paused.
    expect(directorMock).not.toHaveBeenCalled();
  });
});
