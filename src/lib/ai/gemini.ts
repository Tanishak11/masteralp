import { GoogleGenerativeAI } from "@google/generative-ai";
import { logger } from "@/lib/logger";
import type {
  AIProvider,
  ExplanationContext,
  PracticeQuestionContext,
  TeacherSummaryContext,
  GenerateTextOptions,
} from "./provider";
import { FallbackProvider } from "./provider";
import { trackAIUsage } from "@/lib/services/ai-usage-tracker";

const fallback = new FallbackProvider();

export class GeminiProvider implements AIProvider {
  private client: GoogleGenerativeAI;
  private model: string;

  constructor(apiKey?: string, model = "gemini-2.0-flash") {
    const key = apiKey || process.env.GEMINI_API_KEY;
    if (!key) throw new Error("Gemini API key is required");
    this.client = new GoogleGenerativeAI(key);
    this.model = model;
  }

  async generateExplanation(context: ExplanationContext): Promise<string> {
    try {
      const model = this.client.getGenerativeModel({ model: this.model });
      const result = await model.generateContent(
        `You are a learning assistant helping a university student understand a concept they got wrong or are unsure about. Be direct, clear, and supportive. Keep responses under 150 words.\n\nThe student scored ${Math.round(context.percentage)}% on "${context.conceptName}". Their confidence was ${context.confidence.toLowerCase()} and they were ${context.isCorrect ? "correct" : "incorrect"}.${context.questionPrompt ? ` Example question: "${context.questionPrompt}"` : ""} Give a targeted explanation that addresses likely gaps.`
      );
      return result.response.text().trim() || fallback.generateExplanation(context);
    } catch (err) {
      logger.error("Gemini explanation generation failed", { error: err instanceof Error ? err.message : String(err) });
      return fallback.generateExplanation(context);
    }
  }

  async generatePracticeQuestions(
    context: PracticeQuestionContext
  ): Promise<{ prompt: string; options?: string[]; answerKey?: unknown }[]> {
    try {
      const model = this.client.getGenerativeModel({
        model: this.model,
        generationConfig: { responseMimeType: "application/json" },
      });
      const result = await model.generateContent(
        `Generate ${context.count} multiple-choice practice questions about "${context.conceptName}" at ${context.difficulty.toLowerCase()} difficulty for a university student. Return a JSON object with a "questions" array. Each item must have "prompt" (string), "options" (string array of 4 choices), and "correctIndex" (number 0-3).`
      );
      const content = result.response.text();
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
      logger.error("Gemini practice question generation failed", { error: err instanceof Error ? err.message : String(err) });
      return fallback.generatePracticeQuestions(context);
    }
  }

  async generateTeacherSummary(context: TeacherSummaryContext): Promise<string> {
    try {
      const model = this.client.getGenerativeModel({ model: this.model });
      const result = await model.generateContent(
        `You are an education analytics assistant summarizing class performance for a professor. Be concise, data-driven, and actionable. Keep under 100 words.\n\nSummarize: ${context.courseName}, ${context.studentCount} students, ${context.avgScore}% average. Misconceptions in: ${context.misconceptionConcepts.join(", ") || "none"}. Weak topics: ${context.weakTopics.join(", ") || "none"}. ${context.atRiskStudentCount} at-risk students.`
      );
      return result.response.text().trim() || fallback.generateTeacherSummary(context);
    } catch (err) {
      logger.error("Gemini teacher summary failed", { error: err instanceof Error ? err.message : String(err) });
      return fallback.generateTeacherSummary(context);
    }
  }

  async generateText(options: GenerateTextOptions): Promise<string | null> {
    try {
      const config: { responseMimeType?: string } = {};
      if (options.json) config.responseMimeType = "application/json";

      const hasImages = (options.images?.length ?? 0) > 0;
      // Vision requires a multimodal model. gemini-2.0-flash supports it;
      // fall back to 1.5-pro if someone configured an older text-only model.
      const modelName =
        hasImages && this.model.endsWith("-text") ? "gemini-1.5-pro" : this.model;
      const model = this.client.getGenerativeModel({
        model: modelName,
        generationConfig: config,
      });

      const systemMsg = options.messages.find((m) => m.role === "system");
      const userMsgs = options.messages.filter((m) => m.role !== "system");
      const promptText = [
        systemMsg ? systemMsg.content : "",
        ...userMsgs.map((m) => m.content),
      ]
        .filter(Boolean)
        .join("\n\n");

      const startedAt = Date.now();
      const result = hasImages
        ? await model.generateContent([
            { text: promptText },
            ...options.images!.map((img) => ({
              inlineData: { mimeType: img.mimeType, data: img.base64Data },
            })),
          ])
        : await model.generateContent(promptText);
      const text = result.response.text() || null;

      // Fire-and-forget usage persistence for /ops/ai-spend.
      if (options.usageContext) {
        const usage = (result.response as unknown as {
          usageMetadata?: {
            promptTokenCount?: number;
            candidatesTokenCount?: number;
          };
        }).usageMetadata;
        void trackAIUsage({
          provider: "gemini",
          model: this.model,
          inputTokens: usage?.promptTokenCount ?? 0,
          outputTokens: usage?.candidatesTokenCount ?? 0,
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
      logger.error("Gemini generateText failed", { error: err instanceof Error ? err.message : String(err) });
      return null;
    }
  }
}
