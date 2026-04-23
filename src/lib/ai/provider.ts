// Static imports for the concrete providers. Previously these were lazy-
// loaded via require() inside createProvider(), which silently fell through
// to FallbackProvider in Next.js dev when the dynamic require resolution
// failed (turbopack does not always handle "@/lib/..." aliased requires the
// same way as ESM imports). The user-visible symptom was the AI tutor
// returning "I couldn't compose a complete answer just now" because
// FallbackProvider.generateText() returns null. Static imports trade a
// small warm-start cost for correctness.
import { OpenAIProvider } from "./openai";
import { AnthropicProvider } from "./anthropic";
import { GeminiProvider } from "./gemini";

export interface ExplanationContext {
  conceptName: string;
  percentage: number;
  isCorrect: boolean;
  confidence: string;
  questionPrompt?: string;
}

export interface PracticeQuestionContext {
  conceptName: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  count: number;
  existingQuestionPrompts?: string[];
}

export interface TeacherSummaryContext {
  courseName: string;
  studentCount: number;
  avgScore: number;
  misconceptionConcepts: string[];
  weakTopics: string[];
  atRiskStudentCount: number;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AIUsageContext {
  /** Feature label — "class-review" | "ai-grading" | "question-gen" | ... */
  feature: string;
  userId?: string;
  universityId?: string;
  courseId?: string;
}

export interface GenerateTextOptions {
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  json?: boolean;
  /** Optional images attached to the *last* user message. Providers that
   *  don't support vision on their selected model will reject by returning
   *  null (callers must handle that — see ai-grading-vision.ts). */
  images?: ImagePayload[];
  /** Identifies the call site + tenant for /ops/ai-spend attribution.
   *  Persisted asynchronously via trackAIUsage(); never blocks the call. */
  usageContext?: AIUsageContext;
  /** Optional diagnostic hook. Providers invoke this with the underlying
   *  error message before returning null, so callers can surface a reason
   *  without changing the null-means-fallback contract. Reasons:
   *    - "non_retryable" — 4xx like auth/model not found
   *    - "rate_limit_exhausted" — 429 retries exhausted
   *    - "server_error_exhausted" — 5xx retries exhausted
   *    - "empty_completion" — model returned no text */
  onError?: (info: { reason: string; message: string; attempts: number }) => void;
}

/** Multimodal image payload. `base64Data` must be the raw base64 WITHOUT
 *  the `data:image/jpeg;base64,` prefix. `mimeType` is the actual mime of
 *  the bytes (e.g. "image/jpeg" — HEIC must be converted before sending). */
export interface ImagePayload {
  mimeType: string;
  base64Data: string;
}

export interface AIProvider {
  generateExplanation(context: ExplanationContext): Promise<string>;
  generatePracticeQuestions(
    context: PracticeQuestionContext
  ): Promise<{ prompt: string; options?: string[]; answerKey?: unknown }[]>;
  generateTeacherSummary(context: TeacherSummaryContext): Promise<string>;
  generateText(options: GenerateTextOptions): Promise<string | null>;
}

function templateExplanation(context: ExplanationContext): string {
  if (!context.isCorrect && context.confidence === "HIGH") {
    return (
      `You answered questions about "${context.conceptName}" with high confidence but got them wrong. ` +
      `This often indicates a misconception — you may have learned an incorrect rule or pattern. ` +
      `Go back to the source material and look for the specific definition or formula. ` +
      `Try to identify exactly where your understanding diverges from the correct concept.`
    );
  }

  if (context.isCorrect && context.confidence === "LOW") {
    return (
      `You got "${context.conceptName}" right, but your confidence was low. ` +
      `This suggests you may have guessed or are uncertain about the underlying principle. ` +
      `Practice more problems until you can explain the reasoning, not just arrive at the answer.`
    );
  }

  return (
    `You scored ${Math.round(context.percentage)}% on questions about "${context.conceptName}". ` +
    `Focus on reviewing the core definitions and practice problems for this area. ` +
    `Pay particular attention to the underlying concepts rather than memorizing procedures.`
  );
}

function templateTeacherSummary(context: TeacherSummaryContext): string {
  const parts: string[] = [];
  parts.push(
    `${context.courseName}: ${context.studentCount} students, ${context.avgScore}% average score.`
  );
  if (context.misconceptionConcepts.length > 0) {
    parts.push(
      `Misconception signals detected in: ${context.misconceptionConcepts.join(", ")}.`
    );
  }
  if (context.weakTopics.length > 0) {
    parts.push(`Weakest topics: ${context.weakTopics.join(", ")}.`);
  }
  if (context.atRiskStudentCount > 0) {
    parts.push(
      `${context.atRiskStudentCount} student${context.atRiskStudentCount !== 1 ? "s" : ""} flagged as at-risk.`
    );
  }
  return parts.join(" ");
}

export class FallbackProvider implements AIProvider {
  async generateExplanation(context: ExplanationContext): Promise<string> {
    return templateExplanation(context);
  }

  async generatePracticeQuestions(
    context: PracticeQuestionContext
  ): Promise<{ prompt: string }[]> {
    const questions: { prompt: string }[] = [];
    for (let i = 0; i < context.count; i++) {
      questions.push({
        prompt: `Explain the key principles of ${context.conceptName}. What are the most important ideas to understand?`,
      });
    }
    return questions;
  }

  async generateTeacherSummary(
    context: TeacherSummaryContext
  ): Promise<string> {
    return templateTeacherSummary(context);
  }

  async generateText(): Promise<string | null> {
    return null;
  }
}

// ─── Model Catalog ───────────────────────────────────────────────────────────

export type AIProviderKey = "gemini" | "openai" | "anthropic" | "fallback";

export interface AIModelOption {
  id: string;
  label: string;
  description: string;
}

export interface AIProviderOption {
  id: AIProviderKey;
  label: string;
  description: string;
  envKey: string | null;
  models: AIModelOption[];
}

export const AI_PROVIDERS: AIProviderOption[] = [
  {
    id: "gemini",
    label: "Google Gemini",
    description: "Fast, multimodal AI from Google DeepMind",
    envKey: "GEMINI_API_KEY",
    models: [
      { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash", description: "Fastest & most cost-effective" },
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", description: "Best quality-to-cost ratio" },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", description: "Most capable, best for complex tasks" },
    ],
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    description: "Thoughtful, nuanced AI with strong reasoning",
    envKey: "ANTHROPIC_API_KEY",
    models: [
      { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4", description: "Best balance of speed & intelligence" },
      { id: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku", description: "Fastest, great for quick tasks" },
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    description: "GPT & reasoning models from OpenAI",
    envKey: "OPENAI_API_KEY",
    models: [
      { id: "gpt-4o-mini", label: "GPT-4o Mini", description: "Fast & affordable" },
      { id: "gpt-4o", label: "GPT-4o", description: "High intelligence, multimodal" },
      { id: "gpt-4.1", label: "GPT-4.1", description: "Latest flagship model" },
      { id: "gpt-4.1-mini", label: "GPT-4.1 Mini", description: "Compact & efficient" },
      { id: "o3-mini", label: "o3-mini", description: "Reasoning model, great for analysis" },
    ],
  },
  {
    id: "fallback",
    label: "Template-based",
    description: "No API key needed — uses built-in templates",
    envKey: null,
    models: [
      { id: "template", label: "Built-in Templates", description: "Works offline, no cost" },
    ],
  },
];

export function getProviderOption(id: AIProviderKey): AIProviderOption | undefined {
  return AI_PROVIDERS.find((p) => p.id === id);
}

// ─── Provider Factory ────────────────────────────────────────────────────────

let activeProvider: AIProvider | null = null;
let activeConfig: { provider: AIProviderKey; model: string } | null = null;

/**
 * Pick the best available provider when `AI_PROVIDER` is not explicitly set:
 * prefer OpenAI → Anthropic → Gemini → fallback, based on which API keys
 * are present in the environment. Previously this defaulted to the
 * template-only FallbackProvider whenever AI_PROVIDER was unset, which
 * silently destroyed generation quality on deployments that just had an
 * API key set. This was the root cause of the "Based on X: Explain the
 * key concepts covered in this section" bug — the fallback question
 * builder was firing because the factory never picked up OpenAI.
 */
function autoDetectProviderKey(): AIProviderKey {
  const openai = process.env.OPENAI_API_KEY;
  if (openai && openai !== "sk-placeholder" && openai.length > 10) return "openai";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return "fallback";
}

/**
 * Default model per provider when `AI_MODEL` is not explicitly set.
 * We pick models that balance quality with cost for assessment generation:
 *   - OpenAI: gpt-4o-mini (fast, cheap, good enough for grounded generation
 *     with strong prompts). Callers that need higher quality can upgrade
 *     via `AI_MODEL=gpt-4o` or via the professor's Settings page.
 *   - Anthropic: claude-sonnet-4 (best default for reasoning)
 *   - Gemini: gemini-2.0-flash (fast default)
 */
function autoDetectModel(providerKey: AIProviderKey): string | undefined {
  if (process.env.AI_MODEL) return process.env.AI_MODEL;
  switch (providerKey) {
    case "openai":
      return "gpt-4o-mini";
    case "anthropic":
      return "claude-sonnet-4-20250514";
    case "gemini":
      return "gemini-2.0-flash";
    default:
      return undefined;
  }
}

export function getAIProvider(): AIProvider {
  if (activeProvider) return activeProvider;

  const envProvider = process.env.AI_PROVIDER as AIProviderKey | undefined;
  const providerKey: AIProviderKey = envProvider ?? autoDetectProviderKey();
  const model = autoDetectModel(providerKey);

  const provider = createProvider(providerKey, model);

  // Cache + record the active config so the insight panel can display
  // "analyzed with gpt-4o-mini" instead of "analyzed with masteralp-analyzer".
  activeProvider = provider;
  activeConfig = { provider: providerKey, model: model ?? "default" };

  return provider;
}

export function createProvider(
  providerKey: AIProviderKey,
  model?: string,
  apiKey?: string
): AIProvider {
  let provider: AIProvider;

  switch (providerKey) {
    case "gemini": {
      const key = apiKey || process.env.GEMINI_API_KEY;
      if (!key) { provider = new FallbackProvider(); break; }
      provider = new GeminiProvider(key, model || "gemini-2.0-flash");
      break;
    }
    case "anthropic": {
      const key = apiKey || process.env.ANTHROPIC_API_KEY;
      if (!key) { provider = new FallbackProvider(); break; }
      provider = new AnthropicProvider(key, model || "claude-sonnet-4-20250514");
      break;
    }
    case "openai": {
      const key = apiKey || process.env.OPENAI_API_KEY;
      if (!key || key === "sk-placeholder") { provider = new FallbackProvider(); break; }
      // gpt-4.1-mini is the current speed/cost sweet spot for OpenAI's
      // structured-output (JSON mode) calls — measurably faster than
      // gpt-4o-mini on long-context generation, parity-or-better quality
      // on the narrow templated prompts we use for assessment generation.
      // Professor-selected models in Settings still take precedence.
      provider = new OpenAIProvider(key, model || "gpt-4.1-mini");
      break;
    }
    default:
      provider = new FallbackProvider();
  }

  return provider;
}

export function setAIProvider(provider: AIProvider, config?: { provider: AIProviderKey; model: string }) {
  activeProvider = provider;
  activeConfig = config ?? null;
}

export function getActiveConfig() {
  return activeConfig;
}

// ─── Task-specific provider helpers ─────────────────────────────────────────
//
// The default `getAIProvider()` is optimized for cost (gpt-4.1-mini). Two
// specific call sites want different trade-offs and shouldn't be forced to
// go through professor Settings for it:
//
//   - Question generation (one LLM call per slot) wants the best quality
//     model we can afford — prompts are narrow and per-question so the
//     cost-per-assessment is bounded. Uses gpt-4.1 / claude-sonnet-4 /
//     gemini-2.5-pro by default. Override via AI_GENERATION_MODEL.
//
//   - The question critic runs N times per assessment (once per slot,
//     sometimes twice with regen). It needs to be cheap, so it pins to
//     the mini/haiku/flash variants. Override via AI_CHEAP_MODEL.
//
// Both helpers bypass the cached `activeProvider` so the default
// `getAIProvider()` callers are not affected by these picks.

function autoDetectGenerationModel(providerKey: AIProviderKey): string | undefined {
  if (process.env.AI_GENERATION_MODEL) return process.env.AI_GENERATION_MODEL;
  switch (providerKey) {
    case "openai":
      return "gpt-4.1";
    case "anthropic":
      return "claude-sonnet-4-20250514";
    case "gemini":
      return "gemini-2.5-pro";
    default:
      return undefined;
  }
}

function autoDetectCheapModel(providerKey: AIProviderKey): string | undefined {
  if (process.env.AI_CHEAP_MODEL) return process.env.AI_CHEAP_MODEL;
  switch (providerKey) {
    case "openai":
      return "gpt-4.1-mini";
    case "anthropic":
      return "claude-3-5-haiku-20241022";
    case "gemini":
      return "gemini-2.0-flash";
    default:
      return undefined;
  }
}

export function getGenerationAIProvider(): { provider: AIProvider; model: string; providerKey: AIProviderKey } {
  const envProvider = process.env.AI_PROVIDER as AIProviderKey | undefined;
  const providerKey: AIProviderKey = envProvider ?? autoDetectProviderKey();
  const model = autoDetectGenerationModel(providerKey);
  return {
    provider: createProvider(providerKey, model),
    model: model ?? "default",
    providerKey,
  };
}

export function getCheapAIProvider(): { provider: AIProvider; model: string; providerKey: AIProviderKey } {
  const envProvider = process.env.AI_PROVIDER as AIProviderKey | undefined;
  const providerKey: AIProviderKey = envProvider ?? autoDetectProviderKey();
  const model = autoDetectCheapModel(providerKey);
  return {
    provider: createProvider(providerKey, model),
    model: model ?? "default",
    providerKey,
  };
}
