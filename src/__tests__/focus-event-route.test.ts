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
    studentFocusEvent: { createMany: vi.fn() },
  },
}));

import { db } from "@/lib/db";
import { POST } from "@/app/api/student/focus-event/route";

const createMany = db.studentFocusEvent.createMany as ReturnType<typeof vi.fn>;

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/student/focus-event", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  createMany.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/student/focus-event", () => {
  it("returns 400 on malformed JSON without touching the DB", async () => {
    const res = await POST(makeRequest("not-json"));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean; reason: string };
    expect(body.ok).toBe(false);
    expect(body.reason).toBe("invalid_body");
    expect(createMany).not.toHaveBeenCalled();
  });

  it("returns ok with zero counts when events is missing or empty", async () => {
    createMany.mockResolvedValueOnce({ count: 0 });

    const res = await POST(makeRequest({ events: [] }));
    const body = (await res.json()) as {
      ok: boolean;
      written: number;
      skipped: number;
    };
    expect(body.ok).toBe(true);
    expect(body.written).toBe(0);
    expect(body.skipped).toBe(0);
    expect(createMany).not.toHaveBeenCalled();
  });

  it("skips events with disallowed eventType but writes the rest", async () => {
    createMany.mockResolvedValueOnce({ count: 2 });

    const res = await POST(
      makeRequest({
        events: [
          { eventType: "tab_blur", durationMs: 1000 },
          { eventType: "wat", durationMs: 50 },
          { eventType: "idle_start" },
          { eventType: 12 },
        ],
      }),
    );

    const body = (await res.json()) as {
      ok: boolean;
      written: number;
      skipped: number;
    };
    expect(body.ok).toBe(true);
    expect(body.written).toBe(2);
    expect(body.skipped).toBe(2);

    // The createMany call should have received only the 2 valid events.
    const call = createMany.mock.calls[0]![0];
    expect(call.data).toHaveLength(2);
    expect(call.data.map((e: { eventType: string }) => e.eventType)).toEqual([
      "tab_blur",
      "idle_start",
    ]);
  });

  it("clamps durationMs to a non-negative integer", async () => {
    createMany.mockResolvedValueOnce({ count: 3 });

    await POST(
      makeRequest({
        events: [
          { eventType: "tab_blur", durationMs: -50 },
          { eventType: "tab_blur", durationMs: 1234.7 },
          { eventType: "tab_blur", durationMs: "garbage" },
        ],
      }),
    );

    const data = createMany.mock.calls[0]![0]
      .data as Array<{ durationMs: number | null }>;
    expect(data[0].durationMs).toBe(0);
    expect(data[1].durationMs).toBe(1234);
    expect(data[2].durationMs).toBeNull();
  });

  it("caps the batch length at MAX_EVENTS_PER_REQUEST (60)", async () => {
    createMany.mockResolvedValueOnce({ count: 60 });

    const events = Array.from({ length: 75 }, () => ({
      eventType: "tab_focus",
    }));
    const res = await POST(makeRequest({ events }));
    const body = (await res.json()) as { written: number; skipped: number };

    expect(body.written).toBe(60);
    // Surplus 15 are dropped silently before validation, so they don't
    // count as skipped — matches material-engagement parity.
    expect(body.skipped).toBe(0);

    const data = createMany.mock.calls[0]![0].data as unknown[];
    expect(data).toHaveLength(60);
  });

  it("absorbs DB write failures into a 0-count without throwing", async () => {
    createMany.mockRejectedValueOnce(new Error("db down"));

    const res = await POST(
      makeRequest({
        events: [{ eventType: "tab_blur" }],
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      written: number;
      skipped: number;
    };
    expect(body.ok).toBe(true);
    expect(body.written).toBe(0);
    expect(body.skipped).toBe(0);
  });
});
