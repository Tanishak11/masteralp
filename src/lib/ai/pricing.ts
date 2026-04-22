/**
 * Per-model AI pricing (USD per 1M tokens). Edit as list-price updates.
 *
 * We store this in code (not DB) because:
 *   - rates change infrequently;
 *   - versioning rate changes in git makes historical `estimatedCost`
 *     auditable by commit.
 *
 * Unknown models fall back to zero cost — no silent overestimation.
 */
export interface ModelPrice {
  /** USD per 1,000,000 input tokens */
  input: number;
  /** USD per 1,000,000 output tokens */
  output: number;
}

export const MODEL_PRICING_USD_PER_1M: Record<string, ModelPrice> = {
  // ── OpenAI ───────────────────────────────────────────────────────────
  "gpt-4.1-mini": { input: 0.15, output: 0.6 },
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4.1": { input: 2.0, output: 8.0 },
  "gpt-4o": { input: 2.5, output: 10.0 },
  "o3-mini": { input: 1.1, output: 4.4 },

  // ── Anthropic ────────────────────────────────────────────────────────
  "claude-sonnet-4-20250514": { input: 3.0, output: 15.0 },
  "claude-3-5-haiku-20241022": { input: 0.8, output: 4.0 },

  // ── Google ───────────────────────────────────────────────────────────
  "gemini-2.0-flash": { input: 0.1, output: 0.4 },
  "gemini-2.5-pro": { input: 1.25, output: 5.0 },
};

export const UNKNOWN_MODEL_PRICE: ModelPrice = { input: 0, output: 0 };

export function priceFor(model: string): ModelPrice {
  return MODEL_PRICING_USD_PER_1M[model] ?? UNKNOWN_MODEL_PRICE;
}

/**
 * Estimated USD cost for a call with the given token counts.
 * Returns 0 if the model is unknown (safer than guessing).
 */
export function estimateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  const p = priceFor(model);
  const cost =
    (inputTokens / 1_000_000) * p.input + (outputTokens / 1_000_000) * p.output;
  // Clamp to 6 decimal places (matches Decimal(10,6) column).
  return Math.round(cost * 1e6) / 1e6;
}
