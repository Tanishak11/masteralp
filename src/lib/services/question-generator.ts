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
  buildBatchQuestionSystemPrompt,
  buildBatchQuestionUserPrompt,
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

/**
 * Maximum slots per batched generation call. Cap protects output-token
 * reliability (MAX_TOKENS_BY_TYPE × N + scaffolding must stay within the
 * provider's per-call ceiling and not hit JSON truncation) and keeps a
 * single batch's wall-clock from spiking. Same-type groups larger than
 * BATCH_MAX are split into multiple batches by the orchestrator.
 */
export const BATCH_MAX = 5;

export interface BatchGenerationResult {
  /** Per-slot outcomes in input order. Slots the batch call couldn't satisfy
   *  (missing slotId, type mismatch, error entry) carry question=null so the
   *  orchestrator can decide whether to retry them via the single-slot path. */
  results: SlotGenerationResult[];
  /** Whole-batch fallback reason when nothing was salvaged (malformed JSON,
   *  throw, zero matches). Present only when the whole batch was abandoned. */
  batchFallbackReason?: string;
  /** Wall-clock for the batched LLM call. 0 when we bailed before the call. */
  batchDurationMs: number;
  /** How many slots the LLM produced a usable (matched, type-correct) answer
   *  for — the rest need single-slot regeneration if the caller wants them. */
  matched: number;
}

/**
 * Generate N questions of the SAME type in one LLM call.
 *
 * The system prompt is the type's invariant prefix (cacheable) plus a BATCH
 * MODE tail that instructs the model to return `{ "questions": [...] }`.
 * The user prompt enumerates per-item slot specs + units with `=== ITEM i / N
 * (slotId=…) ===` delimiters.
 *
 * Caller contract:
 *   - All slots MUST share the same `slot.type`.
 *   - `slots.length` MUST be ≤ BATCH_MAX. Caller chunks larger groups.
 *   - Returned `results` are in INPUT ORDER. Slots the LLM didn't satisfy
 *     have `question === null` + a descriptive `lastError`; caller re-runs
 *     them through `generateQuestionForSlot` (which has its own retries).
 *   - On LLM throw / unparseable JSON / zero matches, every slot is returned
 *     as `question=null` and `batchFallbackReason` is set so the caller can
 *     fall back wholesale.
 */
export async function generateQuestionsForSlotBatch(
  slots: QuestionPlan[],
  ctx: GenerationContext,
  options?: {
    provider?: AIProvider;
    signal?: AbortSignal;
  }
): Promise<BatchGenerationResult> {
  const batchStart = Date.now();
  if (slots.length === 0) {
    return { results: [], batchDurationMs: 0, matched: 0 };
  }
  if (slots.length > BATCH_MAX) {
    throw new Error(
      `generateQuestionsForSlotBatch: batch size ${slots.length} exceeds BATCH_MAX=${BATCH_MAX}. Chunk the input before calling.`
    );
  }
  const type = slots[0].type;
  for (const s of slots) {
    if (s.type !== type) {
      throw new Error(
        `generateQuestionsForSlotBatch: mixed types (${type} vs ${s.type}). Group by type before calling.`
      );
    }
  }

  const provider = options?.provider ?? getGenerationAIProvider().provider;
  const systemPrompt = buildBatchQuestionSystemPrompt(type);
  const userPrompt = buildBatchQuestionUserPrompt({
    slots,
    guidance: ctx.guidance,
    policy: ctx.policy,
    materialTitles: ctx.materialTitles,
  });

  const perItemBudget = maxTokensForType(type);
  // Budget: per-item output ceiling × N + ~200 for JSON scaffolding. Capped
  // at 12k so even a 5-LA batch (~1100 × 5 = 5500) fits comfortably.
  const maxTokens = Math.min(12_000, perItemBudget * slots.length + 200);

  let raw: string | null = null;
  try {
    if (options?.signal?.aborted) {
      return {
        results: slots.map((slot) => ({
          slot,
          question: null,
          attempts: 0,
          lastError: "aborted",
          durationMs: 0,
        })),
        batchFallbackReason: "aborted",
        batchDurationMs: Date.now() - batchStart,
        matched: 0,
      };
    }
    raw = await provider.generateText({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      maxTokens,
      temperature: PRIMARY_TEMPERATURE,
      json: true,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn("question-generator: batch LLM call threw", {
      assessmentId: ctx.assessmentId,
      type,
      batchSize: slots.length,
      error: msg,
    });
    return {
      results: slots.map((slot) => ({
        slot,
        question: null,
        attempts: 1,
        lastError: `batch_llm_threw: ${msg}`,
        durationMs: 0,
      })),
      batchFallbackReason: "batch_llm_threw",
      batchDurationMs: Date.now() - batchStart,
      matched: 0,
    };
  }

  if (!raw) {
    return {
      results: slots.map((slot) => ({
        slot,
        question: null,
        attempts: 1,
        lastError: "batch_llm_returned_null",
        durationMs: 0,
      })),
      batchFallbackReason: "batch_llm_returned_null",
      batchDurationMs: Date.now() - batchStart,
      matched: 0,
    };
  }

  let parsed: { questions?: unknown };
  try {
    parsed = JSON.parse(raw) as { questions?: unknown };
  } catch (parseErr) {
    const msg = parseErr instanceof Error ? parseErr.message : "unknown";
    logger.warn("question-generator: batch LLM unparseable JSON", {
      assessmentId: ctx.assessmentId,
      type,
      error: msg,
    });
    return {
      results: slots.map((slot) => ({
        slot,
        question: null,
        attempts: 1,
        lastError: `batch_json_parse_failed: ${msg}`,
        durationMs: 0,
      })),
      batchFallbackReason: "batch_json_parse_failed",
      batchDurationMs: Date.now() - batchStart,
      matched: 0,
    };
  }

  const items: unknown[] = Array.isArray(parsed.questions) ? parsed.questions : [];

  // Match each returned item to a slot by slotId (robust to reordering), not
  // by array index. Items that don't have a matching slotId are ignored —
  // the unmatched slot falls through as question=null.
  const bySlotId = new Map<string, Record<string, unknown>>();
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const slotId =
      typeof rec.slotId === "string"
        ? rec.slotId
        : typeof rec.planSlotId === "string"
          ? rec.planSlotId
          : undefined;
    if (!slotId) continue;
    bySlotId.set(slotId, rec);
  }

  const batchDurationMs = Date.now() - batchStart;
  let matched = 0;
  const results: SlotGenerationResult[] = slots.map((slot) => {
    const rec = bySlotId.get(slot.slotId);
    if (!rec) {
      return {
        slot,
        question: null,
        attempts: 1,
        lastError: "batch_missing_slotId",
        durationMs: 0,
      };
    }

    // Per-item explicit error entry — treat as "no question for this slot"
    // so caller falls back to single-slot generation.
    if ("error" in rec && !("type" in rec)) {
      return {
        slot,
        question: null,
        attempts: 1,
        lastError: `batch_item_declined: ${String(rec.error)}`,
        durationMs: 0,
      };
    }

    const question = normalizeGeneratedQuestion(rec, slot);
    if (!question) {
      return {
        slot,
        question: null,
        attempts: 1,
        lastError: "batch_invalid_question_shape",
        durationMs: 0,
      };
    }
    if (question.type !== slot.type) {
      return {
        slot,
        question: null,
        attempts: 1,
        lastError: `batch_type_mismatch: got ${question.type}, expected ${slot.type}`,
        durationMs: 0,
      };
    }
    question.planSlotId = slot.slotId;
    matched += 1;
    return {
      slot,
      question,
      attempts: 1,
      durationMs: 0,
    };
  });

  // If the batch produced < 60% usable slots, flag it so the caller can fall
  // back to single-slot entirely instead of salvaging a half-formed batch.
  const salvageRatio = slots.length > 0 ? matched / slots.length : 0;
  const batchFallbackReason =
    salvageRatio < 0.6 ? "batch_low_salvage_ratio" : undefined;

  return {
    results,
    batchFallbackReason,
    batchDurationMs,
    matched,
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
