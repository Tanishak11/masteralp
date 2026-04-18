import { logger } from "@/lib/logger";
import {
  getGenerationAIProvider,
  type AIProvider,
} from "@/lib/ai/provider";
import type { QuestionPlan } from "@/lib/services/assessment-planner";
import type {
  ProfessorGuidance,
  PolicyRules,
  GeneratedAssessmentQuestion,
} from "@/lib/services/assessment-generation";
import {
  buildQuestionSystemPrompt,
  buildQuestionUserPrompt,
} from "@/lib/services/prompts/question-prompts";

// ───────────────────────────────────────────────────────────────────────────
//  question-generator.ts
//
//  Per-slot LLM generation. Replaces the v1 batched "generate N questions
//  from N units in one call" path with one LLM call per QuestionPlan slot.
//
//  Each call uses a type-specific system prompt (see prompts/question-prompts.ts)
//  that treats the slot spec (type, difficulty, cognitiveLevel, rigorBoost,
//  emphasis, points) as a HARD constraint. If the LLM returns a question
//  that doesn't match the pinned type, we retry once with a stricter
//  reminder. Further quality enforcement happens in question-critic.ts.
// ───────────────────────────────────────────────────────────────────────────

export interface GenerationContext {
  assessmentId: string;
  materialTitles: string[];
  intelligenceContext: string;
  coverageBrief: string;
  guidance: ProfessorGuidance;
  policy: PolicyRules;
}

export interface SlotGenerationResult {
  slot: QuestionPlan;
  question: GeneratedAssessmentQuestion | null;
  attempts: number;
  lastError?: string;
  durationMs: number;
}

export type SlotProgressEvent =
  | {
      stage: "generation:slot-start";
      slotId: string;
      order: number;
      total: number;
    }
  | {
      stage: "generation:slot-complete";
      slotId: string;
      order: number;
      total: number;
      durationMs: number;
      attempts: number;
      failed: boolean;
    };

interface GenerateSlotOptions {
  maxTypeRetries?: number;
  provider?: AIProvider;
  revisionNotes?: string;
  signal?: AbortSignal;
}

const DEFAULT_MAX_TYPE_RETRIES = 1;
const TYPE_RETRY_TEMPERATURE = 0.25;
const PRIMARY_TEMPERATURE = 0.35;

/**
 * Per-type output budgets. Previously a blanket 1200 for every call, which
 * over-reserved TPM on MC/TF/SA (real outputs are 150–400 tokens) and
 * forced us down to concurrency=2 on the 30k gpt-4.1 TPM cap. Each budget
 * includes a ~100-token safety margin over the realistic output ceiling;
 * validator catches truncation if a call does go over.
 */
const MAX_TOKENS_BY_TYPE: Record<string, number> = {
  MULTIPLE_CHOICE: 650,
  MULTIPLE_SELECT: 800,
  TRUE_FALSE: 350,
  SHORT_ANSWER: 550,
  LONG_ANSWER: 1100,
};

function maxTokensForType(type: string): number {
  return MAX_TOKENS_BY_TYPE[type] ?? 800;
}

export async function generateQuestionForSlot(
  slot: QuestionPlan,
  ctx: GenerationContext,
  options?: GenerateSlotOptions
): Promise<SlotGenerationResult> {
  const start = Date.now();
  const maxRetries = options?.maxTypeRetries ?? DEFAULT_MAX_TYPE_RETRIES;
  const provider = options?.provider ?? getGenerationAIProvider().provider;

  let attempts = 0;
  let lastError: string | undefined;

  const systemPrompt = buildQuestionSystemPrompt(slot);
  const userPrompt = buildQuestionUserPrompt({
    slot,
    unit: slot.unit,
    guidance: ctx.guidance,
    policy: ctx.policy,
    intelligenceContext: ctx.intelligenceContext,
    coverageBrief: ctx.coverageBrief,
    materialTitles: ctx.materialTitles,
    revisionNotes: options?.revisionNotes,
  });

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    attempts++;
    if (options?.signal?.aborted) {
      lastError = "aborted";
      break;
    }

    const isRetry = attempt > 0;
    const messages = [
      { role: "system" as const, content: systemPrompt },
      ...(isRetry
        ? [
            {
              role: "system" as const,
              content: `Your previous attempt violated the slot type or difficulty. The pinned type is ${slot.type} and pinned difficulty is ${slot.difficulty}. Return a question with EXACTLY that type and difficulty, or return {"error":"<reason>"}. Do not silently change the type.`,
            },
          ]
        : []),
      { role: "user" as const, content: userPrompt },
    ];

    let raw: string | null = null;
    try {
      raw = await provider.generateText({
        messages,
        maxTokens: maxTokensForType(slot.type),
        temperature: isRetry ? TYPE_RETRY_TEMPERATURE : PRIMARY_TEMPERATURE,
        json: true,
      });
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      logger.warn("question-generator: LLM call threw", {
        assessmentId: ctx.assessmentId,
        slotId: slot.slotId,
        attempt,
        error: lastError,
      });
      continue;
    }

    if (!raw) {
      lastError = "llm_returned_null";
      continue;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (parseErr) {
      lastError = `json_parse_failed: ${parseErr instanceof Error ? parseErr.message : "unknown"}`;
      continue;
    }

    // LLM explicit error response — treat as "no question for this slot".
    if (
      parsed &&
      typeof parsed === "object" &&
      "error" in parsed &&
      !("type" in parsed)
    ) {
      lastError = `llm_declined: ${(parsed as { error?: unknown }).error}`;
      logger.info("question-generator: LLM returned explicit error", {
        assessmentId: ctx.assessmentId,
        slotId: slot.slotId,
        attempt,
        reason: (parsed as { error?: unknown }).error,
      });
      continue;
    }

    const question = normalizeGeneratedQuestion(parsed, slot);
    if (!question) {
      lastError = "invalid_question_shape";
      continue;
    }

    // Type gate: if the LLM returned a different type, retry with a stricter
    // reminder (up to maxRetries). Difficulty mismatch is handled by the
    // critic layer rather than here.
    if (question.type !== slot.type) {
      lastError = `type_mismatch: got ${question.type}, expected ${slot.type}`;
      if (attempt < maxRetries) continue;
      // After retries exhausted, drop — critic would reject anyway.
      return {
        slot,
        question: null,
        attempts,
        lastError,
        durationMs: Date.now() - start,
      };
    }

    // Success.
    question.planSlotId = slot.slotId;
    return {
      slot,
      question,
      attempts,
      durationMs: Date.now() - start,
    };
  }

  return {
    slot,
    question: null,
    attempts,
    lastError,
    durationMs: Date.now() - start,
  };
}

export async function generateQuestionsForPlan(
  slots: QuestionPlan[],
  ctx: GenerationContext,
  onProgress?: (event: SlotProgressEvent) => void,
  options?: { concurrency?: number; provider?: AIProvider }
): Promise<SlotGenerationResult[]> {
  const concurrency = Math.max(1, options?.concurrency ?? 4);
  const provider = options?.provider ?? getGenerationAIProvider().provider;
  const results: SlotGenerationResult[] = new Array(slots.length);
  const total = slots.length;

  let cursor = 0;
  async function worker() {
    while (true) {
      const myIdx = cursor;
      cursor += 1;
      if (myIdx >= slots.length) return;
      const slot = slots[myIdx];
      onProgress?.({
        stage: "generation:slot-start",
        slotId: slot.slotId,
        order: slot.order,
        total,
      });
      const result = await generateQuestionForSlot(slot, ctx, { provider });
      results[myIdx] = result;
      onProgress?.({
        stage: "generation:slot-complete",
        slotId: slot.slotId,
        order: slot.order,
        total,
        durationMs: result.durationMs,
        attempts: result.attempts,
        failed: result.question === null,
      });
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, slots.length) }, () => worker())
  );

  return results;
}

// ── Normalisation ──────────────────────────────────────────────────────────

function normalizeGeneratedQuestion(
  raw: unknown,
  slot: QuestionPlan
): GeneratedAssessmentQuestion | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;

  const type = typeof r.type === "string" ? r.type : null;
  const prompt = typeof r.prompt === "string" ? r.prompt.trim() : "";
  if (!type || !prompt) return null;

  const options = Array.isArray(r.options)
    ? (r.options as unknown[]).map((o) => String(o ?? "").trim())
    : undefined;

  const answerKey = r.answerKey ?? null;
  const explanation = typeof r.explanation === "string" ? r.explanation : "";
  const difficulty = typeof r.difficulty === "string"
    ? (r.difficulty.toUpperCase() as "EASY" | "MEDIUM" | "HARD")
    : slot.difficulty;

  const points =
    typeof r.points === "number" && Number.isFinite(r.points)
      ? r.points
      : slot.points;

  const topic = typeof r.topic === "string" ? r.topic : slot.unit.topic ?? "";
  const concept = typeof r.concept === "string" ? r.concept : slot.unit.concept;

  const sourceReference =
    typeof r.sourceReference === "string" ? r.sourceReference : "";

  const sourceChunks = Array.isArray(r.sourceChunks)
    ? (r.sourceChunks as unknown[])
        .filter((c): c is string => typeof c === "string")
    : [];

  const rationale =
    typeof r.rationale === "string" && r.rationale.length > 0
      ? r.rationale
      : `Assigned to slot ${slot.slotId} (${slot.type}/${slot.difficulty}) from unit ${slot.unit.id}.`;

  const questionCategory =
    typeof r.questionCategory === "string"
      ? (r.questionCategory as GeneratedAssessmentQuestion["questionCategory"])
      : "FOUNDATIONAL";

  const isHighPriority =
    typeof r.isHighPriority === "boolean" ? r.isHighPriority : slot.isImportantTopic;

  return {
    type: type as GeneratedAssessmentQuestion["type"],
    prompt,
    options,
    answerKey,
    explanation,
    difficulty,
    points,
    topic,
    concept,
    sourceReference,
    sourceChunks,
    rationale,
    questionCategory,
    isHighPriority,
    planSlotId: slot.slotId,
  };
}
