import OpenAI from "openai";
import { logger } from "@/lib/logger";
import type {
  AIProvider,
  ExplanationContext,
  PracticeQuestionContext,
  TeacherSummaryContext,
  GenerateTextOptions,
} from "./provider";
import { FallbackProvider } from "./provider";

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
    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: options.messages,
        max_tokens: options.maxTokens ?? 4000,
        temperature: options.temperature ?? 0.5,
        ...(options.json ? { response_format: { type: "json_object" as const } } : {}),
      });
      return response.choices[0]?.message?.content ?? null;
    } catch (err) {
      logger.error("OpenAI generateText failed", { error: err instanceof Error ? err.message : String(err) });
      return null;
    }
  }
}
