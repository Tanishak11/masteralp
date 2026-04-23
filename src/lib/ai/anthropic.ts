import Anthropic from "@anthropic-ai/sdk";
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

export class AnthropicProvider implements AIProvider {
  private client: Anthropic;
  private model: string;

  constructor(apiKey?: string, model = "claude-sonnet-4-20250514") {
    this.client = new Anthropic({
      apiKey: apiKey || process.env.ANTHROPIC_API_KEY,
    });
    this.model = model;
  }

  async generateExplanation(context: ExplanationContext): Promise<string> {
    try {
      const message = await this.client.messages.create({
        model: this.model,
        max_tokens: 300,
        system:
          "You are a learning assistant helping a university student understand a concept they got wrong or are unsure about. Be direct, clear, and supportive. Keep responses under 150 words.",
        messages: [
          {
            role: "user",
            content: `The student scored ${Math.round(context.percentage)}% on "${context.conceptName}". Their confidence was ${context.confidence.toLowerCase()} and they were ${context.isCorrect ? "correct" : "incorrect"}.${context.questionPrompt ? ` Example question: "${context.questionPrompt}"` : ""} Give a targeted explanation that addresses likely gaps.`,
          },
        ],
      });
      const block = message.content[0];
      if (block.type === "text") return block.text.trim();
      return fallback.generateExplanation(context);
    } catch (err) {
      logger.error("Anthropic explanation generation failed", { error: err instanceof Error ? err.message : String(err) });
      return fallback.generateExplanation(context);
    }
  }

  async generatePracticeQuestions(
    context: PracticeQuestionContext
  ): Promise<{ prompt: string; options?: string[]; answerKey?: unknown }[]> {
    try {
      const message = await this.client.messages.create({
        model: this.model,
        max_tokens: 1000,
        system: `Generate ${context.count} multiple-choice practice questions about "${context.conceptName}" at ${context.difficulty.toLowerCase()} difficulty for a university student. Return ONLY valid JSON — a JSON object with a "questions" array. Each item must have "prompt" (string), "options" (string array of 4 choices), and "correctIndex" (number 0-3). No markdown, no explanation.`,
        messages: [
          {
            role: "user",
            content: `Generate ${context.count} practice questions.`,
          },
        ],
      });

      const block = message.content[0];
      if (block.type !== "text") return fallback.generatePracticeQuestions(context);

      const parsed = JSON.parse(block.text);
      const questions = Array.isArray(parsed) ? parsed : parsed.questions;
      if (!Array.isArray(questions)) return fallback.generatePracticeQuestions(context);

      return questions.map((q: { prompt: string; options?: string[]; correctIndex?: number }) => ({
        prompt: q.prompt,
        options: q.options,
        answerKey: q.correctIndex != null ? { correctIndex: q.correctIndex } : undefined,
      }));
    } catch (err) {
      logger.error("Anthropic practice question generation failed", { error: err instanceof Error ? err.message : String(err) });
      return fallback.generatePracticeQuestions(context);
    }
  }

  async generateTeacherSummary(context: TeacherSummaryContext): Promise<string> {
    try {
      const message = await this.client.messages.create({
        model: this.model,
        max_tokens: 200,
        system:
          "You are an education analytics assistant summarizing class performance for a professor. Be concise, data-driven, and actionable. Keep under 100 words.",
        messages: [
          {
            role: "user",
            content: `Summarize: ${context.courseName}, ${context.studentCount} students, ${context.avgScore}% average. Misconceptions in: ${context.misconceptionConcepts.join(", ") || "none"}. Weak topics: ${context.weakTopics.join(", ") || "none"}. ${context.atRiskStudentCount} at-risk students.`,
          },
        ],
      });
      const block = message.content[0];
      if (block.type === "text") return block.text.trim();
      return fallback.generateTeacherSummary(context);
    } catch (err) {
      logger.error("Anthropic teacher summary failed", { error: err instanceof Error ? err.message : String(err) });
      return fallback.generateTeacherSummary(context);
    }
  }

  async generateText(options: GenerateTextOptions): Promise<string | null> {
    try {
      const systemMsg = options.messages.find((m) => m.role === "system");
      const nonSystem = options.messages.filter((m) => m.role !== "system");
      const hasImages = (options.images?.length ?? 0) > 0;

      // Build message list. If images are present, attach them to the LAST
      // user message as image content blocks preceding the text block.
      const mapped = nonSystem.map((m, i) => {
        const isLast = i === nonSystem.length - 1;
        if (hasImages && isLast && m.role === "user") {
          return {
            role: "user" as const,
            content: [
              ...options.images!.map((img) => ({
                type: "image" as const,
                source: {
                  type: "base64" as const,
                  media_type: img.mimeType as
                    | "image/jpeg"
                    | "image/png"
                    | "image/gif"
                    | "image/webp",
                  data: img.base64Data,
                },
              })),
              { type: "text" as const, text: m.content },
            ],
          };
        }
        return {
          role: m.role as "user" | "assistant",
          content: m.content,
        };
      });

      const startedAt = Date.now();
      const message = await this.client.messages.create({
        model: this.model,
        max_tokens: options.maxTokens ?? 4000,
        ...(systemMsg ? { system: systemMsg.content } : {}),
        messages: mapped,
      });
      const block = message.content[0];
      const text = block.type === "text" ? block.text : null;
      // Fire-and-forget usage persistence for /ops/ai-spend.
      if (options.usageContext) {
        void trackAIUsage({
          provider: "anthropic",
          model: this.model,
          inputTokens: message.usage?.input_tokens ?? 0,
          outputTokens: message.usage?.output_tokens ?? 0,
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
      logger.error("Anthropic generateText failed", { error: err instanceof Error ? err.message : String(err) });
      return null;
    }
  }
}
