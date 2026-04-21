import { describe, it, expect, vi, beforeEach } from "vitest";
import { triageBugReport } from "@/lib/services/bug-triage";
import type { AIProvider } from "@/lib/ai/provider";

function makeProvider(response: string | null): AIProvider {
  return {
    generateText: vi.fn().mockResolvedValue(response),
    generateExplanation: vi.fn(),
    generatePracticeQuestions: vi.fn(),
    generateTeacherSummary: vi.fn(),
  } as unknown as AIProvider;
}

const input = {
  title: "Quiz submit button throws 500",
  description: "When a student clicks Submit on CS 47 diagnostic, the page shows a white screen and the server logs 500.",
  pageUrl: "https://masteralp.example/student/assessments/abc",
  route: "/student/assessments/[id]",
  reporterRole: "PROFESSOR",
};

describe("triageBugReport", () => {
  beforeEach(() => vi.clearAllMocks());

  it("parses a clean JSON response from the provider", async () => {
    const provider = makeProvider(JSON.stringify({
      priority: "HIGH",
      category: "data",
      summary: "Submit throws 500 on diagnostic",
      rationale: "Blocks students from completing diagnostics — production-critical path.",
    }));

    const result = await triageBugReport(input, provider);
    expect(result.priority).toBe("HIGH");
    expect(result.category).toBe("data");
    expect(result.summary).toContain("500");
    expect(result.rationale).toContain("Blocks");
  });

  it("strips markdown code fences before parsing", async () => {
    const provider = makeProvider("```json\n" + JSON.stringify({
      priority: "MEDIUM",
      category: "ui",
      summary: "Button misaligned",
      rationale: "Cosmetic.",
    }) + "\n```");

    const result = await triageBugReport(input, provider);
    expect(result.priority).toBe("MEDIUM");
    expect(result.category).toBe("ui");
  });

  it("extracts JSON when wrapped in prose", async () => {
    const provider = makeProvider(
      `Here is my analysis: ${JSON.stringify({
        priority: "LOW",
        category: "ui",
        summary: "typo in label",
        rationale: "Cosmetic.",
      })} — hope that helps!`,
    );

    const result = await triageBugReport(input, provider);
    expect(result.priority).toBe("LOW");
  });

  it("falls back to MEDIUM when the provider returns null", async () => {
    const provider = makeProvider(null);
    const result = await triageBugReport(input, provider);
    expect(result.priority).toBe("MEDIUM");
    expect(result.category).toBe("uncategorized");
  });

  it("falls back when response is not valid JSON", async () => {
    const provider = makeProvider("I'm sorry, I can't do that Dave.");
    const result = await triageBugReport(input, provider);
    expect(result.priority).toBe("MEDIUM");
  });

  it("falls back when priority is missing or invalid", async () => {
    const provider = makeProvider(JSON.stringify({
      priority: "URGENT", // not a valid enum value
      category: "auth",
      summary: "s",
      rationale: "r",
    }));
    const result = await triageBugReport(input, provider);
    expect(result.priority).toBe("MEDIUM");
  });

  it("caps category + summary length", async () => {
    const provider = makeProvider(JSON.stringify({
      priority: "HIGH",
      category: "x".repeat(200),
      summary: "y".repeat(500),
      rationale: "z".repeat(2000),
    }));
    const result = await triageBugReport(input, provider);
    expect(result.category.length).toBeLessThanOrEqual(64);
    expect(result.summary.length).toBeLessThanOrEqual(200);
    expect(result.rationale.length).toBeLessThanOrEqual(1000);
  });

  it("falls back when the provider throws", async () => {
    const provider = {
      generateText: vi.fn().mockRejectedValue(new Error("API down")),
    } as unknown as AIProvider;
    const result = await triageBugReport(input, provider);
    expect(result.priority).toBe("MEDIUM");
  });
});
