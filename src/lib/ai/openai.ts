import OpenAI from "openai";
import { logger } from "@/lib/logger";
import type {
  AIProvider,
  ExplanationContext,
  PracticeQuestionContext,
  TeacherSummaryContext,
  GenerateTextOptions,
} from "./provider";
import { FallbackProvider } from "./fallback";
import { trackAIUsage } from "@/lib/services/ai-usage-tracker";

const fallback = new FallbackProvider();

export class OpenAIProvider implements AIProvider {
  private client: OpenAI;
  private model: string;

  constructor(apiKey?: string, model = "gpt-4o-mini") {
    this.client = new OpenAI({ apiKey: apiKey || process.env.OPENAI_API_KEY });
    this.model = model;
  }

  async generateExplanation(context: ExplanationContext): Promise<string> {
    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          {
            role: "system",
            content:
              "You are a learning assistant helping a university student understand a concept they got wrong or are unsure about. Be direct, clear, and supportive. Keep responses under 150 words.",
          },
          {
            role: "user",
            content: `The student scored ${Math.round(context.percentage)}% on "${context.conceptName}". Their confidence was ${context.confidence.toLowerCase()} and they were ${context.isCorrect ? "correct" : "incorrect"}.${context.questionPrompt ? ` Example question: "${context.questionPrompt}"` : ""} Give a targeted explanation that addresses likely gaps.`,
          },
        ],
        max_tokens: 300,
        temperature: 0.7,
      });
      return response.choices[0]?.message?.content?.trim() ?? fallback.generateExplanation(context);
    } catch (err) {
      logger.error("OpenAI explanation generation failed", { error: err instanceof Error ? err.message : String(err) });
      return fallback.generateExplanation(context);
    }
  }

  async generatePracticeQuestions(
    context: PracticeQuestionContext
  ): Promise<{ prompt: string; options?: string[]; answerKey?: unknown }[]> {
    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          {
            role: "system",
            content: `Generate ${context.count} multiple-choice practice questions about "${context.conceptName}" at ${context.difficulty.toLowerCase()} difficulty for a university student. Return valid JSON array with objects having "prompt" (string), "options" (string array of 4 choices), and "correctIndex" (number 0-3).`,
          },
          {
            role: "user",
            content: `Generate ${context.count} practice questions.`,
          },
        ],
        max_tokens: 1000,
        temperature: 0.8,
        response_format: { type: "json_object" },
      });

      const content = response.choices[0]?.message?.content;
      if (!content) return fallback.generatePracticeQuestions(context);

      const parsed = JSON.parse(content);
      const questions = Array.isArray(parsed) ? parsed : parsed.questions;
      if (!Array.isArray(questions)) return fallback.generatePracticeQuestions(context);

      return questions.map((q: { prompt: string; options?: string[]; correctIndex?: number }) => ({
        prompt: q.prompt,
        options: q.options,
        answerKey: q.correctIndex != null ? { correctIndex: q.correctIndex } : undefined,
      }));
    } catch (err) {
      logger.error("OpenAI practice question generation failed", { error: err instanceof Error ? err.message : String(err) });
      return fallback.generatePracticeQuestions(context);
    }
  }

  async generateTeacherSummary(
    context: TeacherSummaryContext
  ): Promise<string> {
    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          {
            role: "system",
            content:
              "You are an education analytics assistant summarizing class performance for a professor. Be concise, data-driven, and actionable. Keep under 100 words.",
          },
          {
            role: "user",
            content: `Summarize: ${context.courseName}, ${context.studentCount} students, ${context.avgScore}% average. Misconceptions in: ${context.misconceptionConcepts.join(", ") || "none"}. Weak topics: ${context.weakTopics.join(", ") || "none"}. ${context.atRiskStudentCount} at-risk students.`,
          },
        ],
        max_tokens: 200,
        temperature: 0.5,
      });
      return response.choices[0]?.message?.content?.trim() ?? fallback.generateTeacherSummary(context);
    } catch (err) {
      logger.error("OpenAI teacher summary failed", { error: err instanceof Error ? err.message : String(err) });
      return fallback.generateTeacherSummary(context);
    }
  }

  async generateText(options: GenerateTextOptions): Promise<string | null> {
    // 429 TPM rate limits are common when generating N questions in
    // parallel against gpt-4.1 (30k TPM cap on lower tiers). OpenAI's
    // error message includes the retry-after window ("try again in Xs")
    // — parse it and wait, up to 3 attempts. Retries also help with
    // transient 5xx and network hiccups.
    const MAX_ATTEMPTS = 3;
    let lastErr: unknown = null;

    // If images are present, attach them as image_url parts on the last
    // user message. GPT-4o supports vision natively.
    const hasImages = (options.images?.length ?? 0) > 0;
    const messages = hasImages
      ? options.messages.map((m, i) => {
          const isLast = i === options.messages.length - 1;
          if (isLast && m.role === "user") {
            return {
              role: "user" as const,
              content: [
                { type: "text" as const, text: m.content },
                ...options.images!.map((img) => ({
                  type: "image_url" as const,
                  image_url: {
                    url: `data:${img.mimeType};base64,${img.base64Data}`,
                  },
                })),
              ],
            };
          }
          return m;
        })
      : options.messages;

    const startedAt = Date.now();
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      try {
        const response = await this.client.chat.completions.create({
          // Vision requires a vision-capable model; upgrade if the default
          // is a non-vision SKU (e.g. gpt-4o-mini is fine, gpt-3.5 is not).
          model: hasImages && this.model.startsWith("gpt-3") ? "gpt-4o" : this.model,
          messages,
          max_tokens: options.maxTokens ?? 4000,
          temperature: options.temperature ?? 0.5,
          ...(options.json ? { response_format: { type: "json_object" as const } } : {}),
        });
        const text = response.choices[0]?.message?.content ?? null;
        const finish = response.choices[0]?.finish_reason ?? "unknown";
        // Surface empty-string completions too, not just null. OpenAI can
        // return content="" with finish_reason="content_filter" or "length"
        // (e.g. max_tokens consumed by reasoning tokens before any visible
        // output). Without this, askTutor's null check passed but the
        // trimmed string was empty, leaving providerError as null and the
        // operator with no signal as to why the fallback fired.
        if (text === null || text.trim() === "") {
          options.onError?.({
            reason: "empty_completion",
            message: `OpenAI returned no content (finish_reason=${finish}, model=${this.model})`,
            attempts: attempt + 1,
          });
        }
        // Fire-and-forget usage persistence for /ops/ai-spend.
        if (options.usageContext) {
          const usage = response.usage;
          void trackAIUsage({
            provider: "openai",
            model: this.model,
            inputTokens: usage?.prompt_tokens ?? 0,
            outputTokens: usage?.completion_tokens ?? 0,
            feature: options.usageContext.feature,
            userId: options.usageContext.userId,
            universityId: options.usageContext.universityId,
            courseId: options.usageContext.courseId,
            latencyMs: Date.now() - startedAt,
            success: text !== null,
          });
        }
        return text;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const status = (err as { status?: number })?.status;
        const is429 = status === 429 || /\b429\b/.test(msg);
        const is5xx = typeof status === "number" && status >= 500 && status < 600;
        if (!is429 && !is5xx) {
          logger.error("OpenAI generateText failed (non-retryable)", { error: msg });
          options.onError?.({ reason: "non_retryable", message: msg, attempts: attempt + 1 });
          return null;
        }
        if (attempt === MAX_ATTEMPTS - 1) break;
        // Prefer OpenAI's suggested wait ("try again in 14.55s" or "in 420ms").
        const suggested = parseRetryAfterMs(msg);
        const backoff = suggested ?? Math.min(15_000, 1000 * Math.pow(2, attempt));
        logger.warn("OpenAI generateText retrying", {
          attempt: attempt + 1,
          backoffMs: backoff,
          reason: is429 ? "rate_limit" : "server_error",
        });
        await sleep(backoff + 250); // small jitter over the exact retry-after
      }
    }
    const lastMsg = lastErr instanceof Error ? lastErr.message : String(lastErr);
    logger.error("OpenAI generateText failed after retries", { error: lastMsg });
    const status = (lastErr as { status?: number } | null)?.status;
    const reason = status === 429 || /\b429\b/.test(lastMsg)
      ? "rate_limit_exhausted"
      : "server_error_exhausted";
    options.onError?.({ reason, message: lastMsg, attempts: MAX_ATTEMPTS });
    return null;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Parse OpenAI's "Please try again in Xs." / "in Xms." / "in Xm Ys." */
function parseRetryAfterMs(message: string): number | null {
  const msMatch = message.match(/in\s+([\d.]+)\s*ms/i);
  if (msMatch) return Math.round(parseFloat(msMatch[1]));
  const sMatch = message.match(/in\s+([\d.]+)\s*s\b/i);
  if (sMatch) return Math.round(parseFloat(sMatch[1]) * 1000);
  const mMatch = message.match(/in\s+(\d+)m\s*(\d+)s/i);
  if (mMatch) return (parseInt(mMatch[1], 10) * 60 + parseInt(mMatch[2], 10)) * 1000;
  return null;
}
