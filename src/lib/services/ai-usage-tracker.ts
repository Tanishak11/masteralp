import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { estimateCostUsd } from "@/lib/ai/pricing";

/**
 * Fire-and-forget persistence of a single AI-provider call. Never throws —
 * tracker failures MUST NOT break a live LLM request.
 *
 * Call this from provider classes (OpenAIProvider / AnthropicProvider /
 * GeminiProvider) after each `generateText()` completes, passing the token
 * counts pulled from the provider's response.
 */
export interface TrackAIUsageArgs {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  feature: string; // "class-review" | "ai-grading" | ...
  userId?: string;
  universityId?: string;
  courseId?: string;
  latencyMs?: number;
  success?: boolean;
  errorMessage?: string;
}

export async function trackAIUsage(args: TrackAIUsageArgs): Promise<void> {
  try {
    const cost = estimateCostUsd(args.model, args.inputTokens, args.outputTokens);
    await db.aIUsageEvent.create({
      data: {
        userId: args.userId ?? null,
        universityId: args.universityId ?? null,
        courseId: args.courseId ?? null,
        feature: args.feature,
        provider: args.provider,
        model: args.model,
        inputTokens: args.inputTokens,
        outputTokens: args.outputTokens,
        totalTokens: args.inputTokens + args.outputTokens,
        estimatedCost: cost,
        latencyMs: args.latencyMs ?? null,
        success: args.success ?? true,
        errorMessage: args.errorMessage ?? null,
      },
    });
  } catch (err) {
    // Intentionally swallowed — this is observability, not business logic.
    logger.error("ai usage tracking failed", {
      feature: args.feature,
      provider: args.provider,
      model: args.model,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
