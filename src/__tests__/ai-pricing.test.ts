import { describe, it, expect } from "vitest";
import {
  priceFor,
  estimateCostUsd,
  MODEL_PRICING_USD_PER_1M,
  UNKNOWN_MODEL_PRICE,
} from "@/lib/ai/pricing";

describe("priceFor", () => {
  it("returns known rates for modeled providers", () => {
    const p = priceFor("gpt-4.1-mini");
    expect(p).toEqual({ input: 0.15, output: 0.6 });
  });

  it("returns zero-cost fallback for unknown models", () => {
    const p = priceFor("totally-unknown-model-v999");
    expect(p).toEqual(UNKNOWN_MODEL_PRICE);
    expect(p.input).toBe(0);
    expect(p.output).toBe(0);
  });

  it("has an entry for every common production model", () => {
    const required = [
      "gpt-4.1-mini",
      "gpt-4.1",
      "claude-sonnet-4-20250514",
      "claude-3-5-haiku-20241022",
      "gemini-2.0-flash",
      "gemini-2.5-pro",
    ];
    for (const m of required) {
      expect(MODEL_PRICING_USD_PER_1M[m]).toBeDefined();
    }
  });
});

describe("estimateCostUsd", () => {
  it("computes cost from input + output tokens", () => {
    // claude-sonnet: $3 / 1M input, $15 / 1M output
    // 10k in + 2k out → (10000/1e6)*3 + (2000/1e6)*15 = 0.03 + 0.03 = 0.06
    const cost = estimateCostUsd("claude-sonnet-4-20250514", 10_000, 2_000);
    expect(cost).toBeCloseTo(0.06, 6);
  });

  it("uses per-provider rates independently", () => {
    // gemini-2.0-flash: $0.10 / 1M input, $0.40 / 1M output
    const cost = estimateCostUsd("gemini-2.0-flash", 1_000_000, 1_000_000);
    // = 1*0.10 + 1*0.40 = 0.50
    expect(cost).toBeCloseTo(0.5, 6);
  });

  it("returns 0 without throwing when the model is unknown", () => {
    const cost = estimateCostUsd("no-such-model", 50_000, 50_000);
    expect(cost).toBe(0);
  });

  it("handles zero token counts cleanly", () => {
    const cost = estimateCostUsd("gpt-4.1-mini", 0, 0);
    expect(cost).toBe(0);
  });

  it("rounds to 6 decimal places (matches DB column precision)", () => {
    // 1 input token on gpt-4.1-mini = 0.15 / 1e6 = 1.5e-7 → rounds to 0.0000002
    const cost = estimateCostUsd("gpt-4.1-mini", 1, 0);
    // 6-decimal rounding → 0 since 1.5e-7 is below precision
    expect(cost).toBe(0);
    // But 100 tokens: 100 * 0.15 / 1e6 = 1.5e-5 → rounds to 0.000015
    expect(estimateCostUsd("gpt-4.1-mini", 100, 0)).toBeCloseTo(0.000015, 6);
  });
});
