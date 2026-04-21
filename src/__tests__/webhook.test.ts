import { describe, it, expect, vi, beforeEach } from "vitest";
import { emitWebhook, registerWebhook, clearWebhooks } from "@/lib/webhooks";

describe("Webhook system", () => {
  beforeEach(() => {
    clearWebhooks();
    vi.restoreAllMocks();
  });

  it("sends payload to registered webhook", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    registerWebhook({
      url: "https://example.com/webhook",
      secret: "test-secret",
      events: ["assessment.graded"],
    });

    await emitWebhook("assessment.graded", {
      assessmentId: "123",
      studentId: "456",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("https://example.com/webhook");
    expect(options.method).toBe("POST");

    const body = JSON.parse(options.body);
    expect(body.event).toBe("assessment.graded");
    expect(body.data.assessmentId).toBe("123");
    expect(body.timestamp).toBeDefined();

    expect(options.headers["X-MasterAlp-Event"]).toBe("assessment.graded");
    expect(options.headers["X-MasterAlp-Signature"]).toMatch(/^sha256=/);
  });

  it("does not call webhook for non-matching events", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    registerWebhook({
      url: "https://example.com/webhook",
      secret: "secret",
      events: ["student.enrolled"],
    });

    await emitWebhook("assessment.graded", { id: "123" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("handles delivery failures gracefully", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: false, status: 500 });
    vi.stubGlobal("fetch", fetchMock);

    registerWebhook({
      url: "https://example.com/fail",
      secret: "secret",
      events: ["assessment.graded"],
    });

    await expect(
      emitWebhook("assessment.graded", { id: "123" })
    ).resolves.not.toThrow();
  });

  it("includes HMAC signature in headers", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    registerWebhook({
      url: "https://example.com/hook",
      secret: "my-secret",
      events: ["intervention.created"],
    });

    await emitWebhook("intervention.created", { courseId: "abc" });

    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers["X-MasterAlp-Signature"]).toMatch(/^sha256=[0-9a-f]{64}$/);
  });
});
