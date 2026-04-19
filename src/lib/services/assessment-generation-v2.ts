import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { type GenerationStatus } from "@/generated/prisma/client";
import {
  retrieveChunks,
  analyzeCoverage,
} from "@/lib/services/retrieval";
import { getInsightsForMaterials } from "@/lib/services/material-analysis";
import { resolveAnchorsForTopics } from "@/lib/services/material-grounding";
import { filterChunksForGeneration, validateQuestions } from "@/lib/services/assessment-quality";
import { extractAssessableUnits } from "@/lib/services/assessable-units";
import {
  buildIntelligenceContext,
  buildStrictUnitFallback,
  dedupe,
  type ProfessorGuidance,
  type PolicyRules,
  type GeneratedAssessmentResult,
  type GeneratedAssessmentQuestion,
  type GenerationProgressEvent,
  type ProgressCallback,
} from "@/lib/services/assessment-generation";
import { planAssessment, type QuestionPlan } from "@/lib/services/assessment-planner";
import {
  generateQuestionForSlot,
  generateQuestionsForSlotBatch,
  BATCH_MAX,
  type GenerationContext,
  type SlotGenerationResult,
} from "@/lib/services/question-generator";
import {
  critiqueAndRegenerate,
  criticBatchLLM,
  criticProgrammatic,
  type CriticJudgment,
} from "@/lib/services/question-critic";
import { getGenerationAIProvider, getCheapAIProvider } from "@/lib/ai/provider";
import type { MaterialIntelligence } from "@/lib/ai/materials-generation";

// ───────────────────────────────────────────────────────────────────────────
//  assessment-generation-v2.ts
//
//  The v2 plan → generate → critic pipeline. Dispatched to by the public
//  generateAssessment() in assessment-generation.ts when
//  process.env.ASSESSMENT_PIPELINE ≠ "v1".
//
//  Flow:
//    1. Retrieval + chunk quality gate (shared with v1)
//    2. Assessable unit extraction (shared with v1)
//    3. Deterministic planner builds QuestionPlan[] from units + guidance
//    4. Per-slot generation in parallel (concurrency=4)
//    5. Programmatic + LLM critic with up to 2 regeneration attempts per slot
//    6. Post-hoc validator (same as v1) drops anything residually bad
//    7. Shortfall backfill via strict unit fallback ONLY if dropped > 30%
//    8. Persist — caller handles
// ───────────────────────────────────────────────────────────────────────────

export interface GenerateAssessmentV2Args {
  assessmentId: string;
  courseId: string;
  assessmentType: string;
  materialIds: string[];
  guidance: ProfessorGuidance;
  policy: PolicyRules;
  userId: string;
  onProgress?: ProgressCallback;
}

// Concurrency of 4 is the default now that per-type maxTokens, trimmed
// prompts, and the batched critic cut peak TPM by ~40%. A 15-question
// BALANCED assessment previously reserved ~77k tokens/min at concurrency=2
// (already over the 30k cap without retries) and now reserves ~35–45k/min
// spread across 4 generators plus one batched critic. The 429 retry+backoff
// in the provider still absorbs any spikes. Lower via env for ops safety.
const GENERATION_CONCURRENCY = Number(
  process.env.ASSESSMENT_GENERATION_CONCURRENCY ?? "4"
);

// Batched generation groups slots by type and issues one LLM call per batch
// (size ≤ BATCH_MAX). Invariant system prompt is paid once per batch instead
// of once per slot, and OpenAI prompt caching still amortises it across
// same-type batches. Defaults to ON; flip to "off" to fall back to the
// per-slot path unchanged. Any slot a batch can't satisfy (missing slotId,
// type mismatch, explicit error) transparently retries via generateQuestionForSlot.
const BATCH_GENERATION_ENABLED =
  (process.env.ASSESSMENT_GENERATION_BATCH ?? "on").toLowerCase() !== "off";

// Selective LLM critic: the batched cheap-model critic confirms-pass almost
// unconditionally on EASY + RECALL + rigor=0 slots that already passed the
// programmatic layer. Skipping those from the batch saves ~300 tokens per
// skipped slot and keeps the quality floor intact — the programmatic layer
// still runs in critiqueAndRegenerate, and anything it flags triggers the
// full per-slot regen path (which calls criticLLM on retries). Any slot
// flagged by the programmatic layer, any slot with rigor ≥ 1, any non-EASY
// or non-RECALL slot, or any professor-pinned "important topic" slot still
// goes through the batch critic as before.
const SELECTIVE_CRITIC_ENABLED =
  (process.env.ASSESSMENT_CRITIC_SELECTIVE ?? "on").toLowerCase() !== "off";

/** Slot-level skip predicate. Programmatic-critic verdict is checked at the
 *  call site (it's the reason for the earlier-than-usual programmatic run). */
function shouldSkipLLMCritic(slot: QuestionPlan, progVerdict: string): boolean {
  if (slot.difficulty !== "EASY") return false;
  if (slot.cognitiveLevel !== "RECALL") return false;
  if (slot.rigorBoost >= 1) return false;
  if (slot.isImportantTopic) return false;
  if (progVerdict !== "pass") return false;
  return true;
}

/** A synthesised pass judgment used to seed critiqueAndRegenerate when the
 *  batched LLM critic was skipped for this slot. The programmatic layer
 *  still runs downstream — if it dissents, the merged verdict wins and the
 *  regen loop's per-slot criticLLM call takes over. */
function synthesisedPassJudgment(): CriticJudgment {
  return {
    verdict: "pass",
    score: 1,
    findings: [
      {
        layer: "llm",
        code: "llm_critic_skipped_selective",
        severity: "info",
        message:
          "LLM critic skipped: slot matched EASY+RECALL+rigor=0+!important and passed programmatic critic.",
      },
    ],
  };
}

export async function generateAssessmentV2(
  args: GenerateAssessmentV2Args
): Promise<GeneratedAssessmentResult> {
  const { assessmentId, courseId, assessmentType, materialIds, guidance, policy, userId, onProgress } = args;

  // Set status to GENERATING. If the config row is missing (race, re-run,
  // manual deletion) we don't want Prisma's "no record to update" to mask
  // whatever real problem caused it — log and continue.
  try {
    await db.assessmentGenerationConfig.update({
      where: { assessmentId },
      data: { generationStatus: "GENERATING" as GenerationStatus },
    });
  } catch (statusErr) {
    logger.warn("assessment-generation-v2: could not set GENERATING status", {
      assessmentId,
      error: statusErr instanceof Error ? statusErr.message : String(statusErr),
    });
  }

  try {
    const course = await db.course.findUnique({
      where: { id: courseId },
      select: { id: true, professorId: true },
    });

    // ── STAGE 0: Retrieval ──
    const intel = await getInsightsForMaterials(materialIds);
    const guidanceTopics = (guidance.importantTopics ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const requiredTopics = (guidance.requiredTopics ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const extractedHighPriorityTopics =
      intel?.topics
        ?.filter((t: { importance?: string }) => t.importance === "HIGH")
        .map((t: { name: string }) => t.name) ?? [];
    const extractedOtherTopics =
      intel?.topics
        ?.filter((t: { importance?: string }) => t.importance !== "HIGH")
        .map((t: { name: string }) => t.name) ?? [];
    const allTopicHints = dedupe([
      ...guidanceTopics,
      ...requiredTopics,
      ...extractedHighPriorityTopics,
      ...extractedOtherTopics,
    ]).slice(0, 18);
    const allConceptHints = (intel?.concepts ?? [])
      .map((c: { name: string }) => c.name)
      .slice(0, 20);

    const allowedUserIds = course?.professorId
      ? [userId, course.professorId]
      : undefined;

    const topicResolutions = await resolveAnchorsForTopics(allTopicHints, {
      courseId,
      userId,
      allowedUserIds,
      materialIds,
      perTopicLimit: 3,
    });

    const rawChunks = await retrieveChunks({
      materialIds,
      query: [
        guidance.importantTopics,
        guidance.requiredTopics,
        guidance.commonMistakes,
      ]
        .filter(Boolean)
        .join(" "),
      topicHints: allTopicHints,
      conceptHints: allConceptHints,
      topK: 36,
      userId,
      allowedUserIds,
      includeUnmatched: true,
    });

    const qualityFilter = filterChunksForGeneration(rawChunks);
    const chunks = qualityFilter.kept.map((k) => k.chunk);

    logger.info("assessment-generation-v2: chunk quality gate", {
      assessmentId,
      totalChunks: qualityFilter.total,
      kept: qualityFilter.kept.length,
      rejected: qualityFilter.rejected.length,
    });
    onProgress?.({ stage: "retrieval", chunkCount: chunks.length } satisfies GenerationProgressEvent);

    if (chunks.length === 0) {
      throw new Error(
        "No usable content was found in the selected materials. The chunks " +
          "were rejected as non-academic (announcements, logistics, empty " +
          "headings, or broken extraction). Please check the materials or " +
          "add substantive content."
      );
    }

    const intelligenceContext = buildIntelligenceContext(
      intel as unknown as MaterialIntelligence | undefined
    );

    const topicNames = intel?.topics?.map((t: { name: string }) => t.name) ?? [];
    const coverage = analyzeCoverage(chunks, [...topicNames, ...guidanceTopics]);

    const coverageBriefParts: string[] = [];
    for (const res of topicResolutions) {
      if (res.anchors.length === 0) continue;
      const anchorLine = res.anchors
        .map((a) => {
          const sec = a.sectionTitle ? `[${a.sectionTitle}] ` : "";
          const pg = a.pageNumber ? ` p.${a.pageNumber}` : "";
          return `    • ${sec}${a.materialTitle}${pg} {{CHUNK:${a.chunkId}}}`;
        })
        .join("\n");
      coverageBriefParts.push(`- ${res.topic} (${res.coverage})\n${anchorLine}`);
    }
    const coverageBrief =
      coverageBriefParts.length > 0
        ? `\n--- GROUNDING BRIEF (topic → best chunks) ---\n${coverageBriefParts.join("\n")}\n`
        : "";

    const materialTitles = [...new Set(chunks.map((c) => c.materialTitle))];

    // ── STAGE 1: Extract assessable units ──
    const unitExtraction = await extractAssessableUnits(qualityFilter.kept, {
      targetCount: guidance.questionCount,
      topicHints: allTopicHints,
      conceptHints: allConceptHints,
      materialTitles,
    });

    logger.info("assessment-generation-v2: unit extraction", {
      assessmentId,
      unitCount: unitExtraction.units.length,
      usedFallback: unitExtraction.usedFallback,
      targetCount: guidance.questionCount,
    });
    onProgress?.({ stage: "extraction", unitCount: unitExtraction.units.length } satisfies GenerationProgressEvent);

    if (unitExtraction.units.length === 0) {
      // Nothing to plan from — strict fallback path (same as v1 last-resort).
      const fallback = buildStrictUnitFallback(
        assessmentType,
        guidance,
        [],
        materialTitles,
        "no_assessable_units"
      );
      await finishWithResult(assessmentId, fallback, materialIds, materialTitles, coverage);
      onProgress?.({ stage: "complete" } satisfies GenerationProgressEvent);
      return fallback;
    }

    // ── STAGE 2: Plan (deterministic) ──
    const plan = planAssessment({
      units: unitExtraction.units,
      guidance,
      policy,
      assessmentType: assessmentType as "QUIZ" | "EXAM" | "BENCHMARK",
    });

    logger.info("assessment-generation-v2: plan built", {
      assessmentId,
      slotCount: plan.slots.length,
      unitShortfall: plan.unitShortfall,
      warnings: plan.warnings.length,
      byType: plan.distribution.byType,
      byDifficulty: plan.distribution.byDifficulty,
    });
    onProgress?.({
      stage: "planning",
      slotCount: plan.slots.length,
      warnings: plan.warnings.length,
    } satisfies GenerationProgressEvent);

    if (plan.slots.length === 0) {
      const fallback = buildStrictUnitFallback(
        assessmentType,
        guidance,
        unitExtraction.units,
        materialTitles,
        "planner_produced_no_slots"
      );
      await finishWithResult(assessmentId, fallback, materialIds, materialTitles, coverage);
      onProgress?.({ stage: "complete" } satisfies GenerationProgressEvent);
      return fallback;
    }

    // ── STAGE 3: Per-slot generation + critic ──
    const genCfg = getGenerationAIProvider();
    const critCfg = getCheapAIProvider();
    logger.info("assessment-generation-v2: invoking LLM", {
      assessmentId,
      generator: `${genCfg.providerKey}/${genCfg.model}`,
      critic: `${critCfg.providerKey}/${critCfg.model}`,
      slots: plan.slots.length,
      concurrency: GENERATION_CONCURRENCY,
    });

    onProgress?.({
      stage: "generation:start",
      totalSlots: plan.slots.length,
    } satisfies GenerationProgressEvent);

    const ctx: GenerationContext = {
      assessmentId,
      materialTitles,
      intelligenceContext,
      coverageBrief,
      guidance,
      policy,
    };

    // Produce an initial question per slot. When batching is enabled (default)
    // we group slots by type and issue one LLM call per batch of ≤ BATCH_MAX
    // same-type slots — the invariant system prompt is paid once per batch
    // rather than once per slot. Slots the batch can't satisfy (missing
    // slotId, type mismatch, explicit per-item error, or whole-batch JSON
    // failure) fall back transparently to per-slot generation, which keeps
    // the single-slot type-retry and revisionNotes paths intact for regen.
    //
    // SSE contract is preserved: we emit one `generation:slot-complete` per
    // slot in plan order so the wizard progress UI doesn't change.
    const initialResults: SlotGenerationResult[] = new Array(plan.slots.length);

    // Index each slot by slotId for mapping batch results back into the
    // plan-order results array without shifting indices.
    const slotOrderById = new Map<string, number>();
    plan.slots.forEach((s, i) => slotOrderById.set(s.slotId, i));

    if (BATCH_GENERATION_ENABLED) {
      // Group slots by type, chunk each group into ≤ BATCH_MAX batches.
      const slotsByType = new Map<string, QuestionPlan[]>();
      for (const s of plan.slots) {
        const list = slotsByType.get(s.type) ?? [];
        list.push(s);
        slotsByType.set(s.type, list);
      }
      const batches: QuestionPlan[][] = [];
      for (const group of slotsByType.values()) {
        for (let i = 0; i < group.length; i += BATCH_MAX) {
          batches.push(group.slice(i, i + BATCH_MAX));
        }
      }

      logger.info("assessment-generation-v2: batched generation", {
        assessmentId,
        batches: batches.length,
        totalSlots: plan.slots.length,
        byType: Object.fromEntries(
          Array.from(slotsByType.entries()).map(([t, g]) => [t, g.length])
        ),
      });

      await parallelMap(batches, GENERATION_CONCURRENCY, async (batch) => {
        const batchResult = await generateQuestionsForSlotBatch(batch, ctx, {
          provider: genCfg.provider,
        });

        // Whole-batch fallback: if the LLM threw, returned unparseable JSON,
        // or salvaged < 60% of items, retry every slot in this batch via
        // the single-slot path. This preserves the regen loop's contract
        // and burns an extra per-slot call only when the batched call
        // produced nothing usable.
        if (batchResult.batchFallbackReason) {
          logger.warn("assessment-generation-v2: batch fallback to per-slot", {
            assessmentId,
            type: batch[0].type,
            batchSize: batch.length,
            matched: batchResult.matched,
            reason: batchResult.batchFallbackReason,
          });
          await parallelMap(
            batch,
            Math.max(1, Math.floor(GENERATION_CONCURRENCY / 2)),
            async (slot) => {
              const r = await generateQuestionForSlot(slot, ctx, {
                provider: genCfg.provider,
              });
              const idx = slotOrderById.get(slot.slotId)!;
              initialResults[idx] = r;
              onProgress?.({
                stage: "generation:slot-complete",
                order: slot.order,
                total: plan.slots.length,
                durationMs: r.durationMs,
                attempts: r.attempts,
                failed: r.question === null,
              } satisfies GenerationProgressEvent);
            }
          );
          return;
        }

        // Partial salvage: keep every matched item from the batch, retry
        // only the unmatched ones individually. Also attribute the batched
        // wall-clock cost across matched items so telemetry stays useful.
        const matchedSlotIds = new Set<string>();
        const perMatchedDuration =
          batchResult.matched > 0
            ? Math.round(batchResult.batchDurationMs / batchResult.matched)
            : 0;
        for (const r of batchResult.results) {
          if (r.question) {
            matchedSlotIds.add(r.slot.slotId);
            const annotated: SlotGenerationResult = {
              ...r,
              durationMs: perMatchedDuration,
            };
            const idx = slotOrderById.get(r.slot.slotId)!;
            initialResults[idx] = annotated;
            onProgress?.({
              stage: "generation:slot-complete",
              order: r.slot.order,
              total: plan.slots.length,
              durationMs: annotated.durationMs,
              attempts: annotated.attempts,
              failed: false,
            } satisfies GenerationProgressEvent);
          }
        }
        const unmatchedSlots = batch.filter(
          (s) => !matchedSlotIds.has(s.slotId)
        );
        if (unmatchedSlots.length > 0) {
          await parallelMap(
            unmatchedSlots,
            Math.max(1, Math.floor(GENERATION_CONCURRENCY / 2)),
            async (slot) => {
              const r = await generateQuestionForSlot(slot, ctx, {
                provider: genCfg.provider,
              });
              const idx = slotOrderById.get(slot.slotId)!;
              initialResults[idx] = r;
              onProgress?.({
                stage: "generation:slot-complete",
                order: slot.order,
                total: plan.slots.length,
                durationMs: r.durationMs,
                attempts: r.attempts,
                failed: r.question === null,
              } satisfies GenerationProgressEvent);
            }
          );
        }
      });
    } else {
      // Legacy per-slot path — identical to the pre-batching behaviour.
      await parallelMap(plan.slots, GENERATION_CONCURRENCY, async (slot) => {
        const r = await generateQuestionForSlot(slot, ctx, {
          provider: genCfg.provider,
        });
        const idx = slotOrderById.get(slot.slotId)!;
        initialResults[idx] = r;
        onProgress?.({
          stage: "generation:slot-complete",
          order: slot.order,
          total: plan.slots.length,
          durationMs: r.durationMs,
          attempts: r.attempts,
          failed: r.question === null,
        } satisfies GenerationProgressEvent);
      });
    }

    // ── Critique: batched first pass ──
    //
    // Previously we called criticLLM once per slot (N calls → ~N × 1,100
    // tokens). Batching all non-null questions into ONE critic call drops
    // that to a single ~11k-token call, amortising the ~620-token system
    // prompt across the batch. Same verdict rubric; missing judgments
    // fall back to pass-through + programmatic floor. Any "revise" slot
    // still regens per-slot (with its own criticLLM call) so regen
    // feedback quality is unchanged.
    const successful = initialResults.filter((r) => r.question !== null);

    // Selective critic: run programmatic critic once up-front on each
    // successful slot, then only send slots that need LLM judgment to the
    // batched cheap-model critic. Skipped slots get a synthesised pass
    // judgment as their seed — the programmatic layer still runs inside
    // critiqueAndRegenerate and any dissent triggers the regen loop with
    // its own per-slot criticLLM call.
    const batchJudgments = new Map<string, CriticJudgment>();
    const sendToBatch: { question: GeneratedAssessmentQuestion; slot: QuestionPlan; unit: typeof successful[number]["slot"]["unit"] }[] = [];
    let skippedByFilter = 0;

    for (const r of successful) {
      const q = r.question!;
      if (SELECTIVE_CRITIC_ENABLED) {
        const prog = criticProgrammatic(q, r.slot, r.slot.unit);
        if (shouldSkipLLMCritic(r.slot, prog.verdict)) {
          batchJudgments.set(r.slot.slotId, synthesisedPassJudgment());
          skippedByFilter += 1;
          continue;
        }
      }
      sendToBatch.push({ question: q, slot: r.slot, unit: r.slot.unit });
    }

    const batchStart = Date.now();
    if (sendToBatch.length > 0) {
      const llmJudgments = await criticBatchLLM(sendToBatch, {
        provider: critCfg.provider,
      });
      for (const [slotId, j] of llmJudgments) {
        batchJudgments.set(slotId, j);
      }
    }
    logger.info("assessment-generation-v2: batched critic complete", {
      assessmentId,
      sentToLLM: sendToBatch.length,
      skippedByFilter,
      judgmentCount: batchJudgments.size,
      durationMs: Date.now() - batchStart,
    });

    // Per-slot regen: for slots the batched critic flagged revise/reject,
    // critiqueAndRegenerate will run its regen loop with per-slot criticLLM
    // calls using the batched judgment as the first-pass seed.
    let passCount = 0;
    let reviseCount = 0;
    let dropCount = 0;
    const critiqueHistory: {
      slotId: string;
      finalJudgment: CriticJudgment;
      attempts: number;
    }[] = [];

    const criticResults = await parallelMap(
      initialResults,
      Math.max(1, Math.floor(GENERATION_CONCURRENCY / 2)),
      async (initial) => {
        const seed = batchJudgments.get(initial.slot.slotId);
        const cr = await critiqueAndRegenerate(initial, ctx, {
          criticProvider: critCfg.provider,
          generatorProvider: genCfg.provider,
          maxRetries: 2,
          seedLLMJudgment: seed,
        });
        critiqueHistory.push({
          slotId: cr.slot.slotId,
          finalJudgment: cr.finalJudgment,
          attempts: cr.attempts,
        });
        if (cr.question) {
          if (cr.history.some((h) => h.judgment.verdict === "revise")) {
            reviseCount += 1;
          } else {
            passCount += 1;
          }
        } else {
          dropCount += 1;
        }
        return cr;
      }
    );

    onProgress?.({
      stage: "critique",
      passed: passCount,
      revised: reviseCount,
      dropped: dropCount,
    } satisfies GenerationProgressEvent);

    logger.info("assessment-generation-v2: critique complete", {
      assessmentId,
      passed: passCount,
      revised: reviseCount,
      dropped: dropCount,
      sampleDrops: critiqueHistory
        .filter((h) => h.finalJudgment.verdict !== "pass")
        .slice(0, 5)
        .map((h) => ({
          slot: h.slotId,
          verdict: h.finalJudgment.verdict,
          findings: h.finalJudgment.findings.slice(0, 3).map((f) => f.code),
        })),
    });

    let questions: GeneratedAssessmentQuestion[] = criticResults
      .map((cr) => cr.question)
      .filter((q): q is GeneratedAssessmentQuestion => q !== null);

    const warnings: string[] = [...plan.warnings];
    if (dropCount > 0) {
      warnings.push(
        `${dropCount} of ${plan.slots.length} slots were dropped by the critic (bad type/difficulty/distractor/answer). The remaining questions passed quality review.`
      );
    }

    // ── STAGE 4: Post-hoc validator (identical to v1 defence in depth) ──
    const validated = validateQuestions(questions);
    if (validated.rejected.length > 0) {
      logger.warn("assessment-generation-v2: post-hoc validator rejected", {
        assessmentId,
        rejectedCount: validated.rejected.length,
      });
    }
    questions = validated.accepted;
    onProgress?.({
      stage: "validation",
      accepted: validated.accepted.length,
      rejected: validated.rejected.length,
    } satisfies GenerationProgressEvent);

    // ── STAGE 5: Shortfall backfill (only if dropout > 30%) ──
    const dropRate = plan.slots.length > 0 ? (plan.slots.length - questions.length) / plan.slots.length : 0;
    if (dropRate > 0.3 && unitExtraction.units.length > 0) {
      const missing = plan.slots.length - questions.length;
      logger.warn("assessment-generation-v2: shortfall backfill", {
        assessmentId,
        dropRate,
        missing,
      });
      const backfill = buildStrictUnitFallback(
        assessmentType,
        { ...guidance, questionCount: missing },
        unitExtraction.units,
        materialTitles,
        "dropout_over_30pct"
      );
      questions = questions.concat(backfill.questions.slice(0, missing));
      warnings.push(
        `Over 30% of planned slots failed the critic — backfilled ${Math.min(missing, backfill.questions.length)} questions from unit templates. Review these carefully.`
      );
    }

    const result: GeneratedAssessmentResult = {
      title: deriveAssessmentTitle(assessmentType, materialTitles),
      instructions: "Answer each question using the concepts from your course materials.",
      questions,
      coverageLevel: coverageLevel(questions.length, plan.slots.length),
      confidenceLevel:
        dropRate > 0.3 ? "LOW" : passCount > reviseCount ? "HIGH" : "MEDIUM",
      topicDistribution: histogram(questions, (q) => q.topic || "General"),
      difficultyDistribution: histogram(questions, (q) => q.difficulty),
      warnings,
      sourceAttribution: materialTitles,
      generationSummary: `Plan → generate → critic pipeline produced ${questions.length} questions from ${plan.slots.length} planned slots across ${materialTitles.length} material(s). ${passCount} passed critic on first attempt, ${reviseCount} were revised, ${dropCount} were dropped.`,
      designRationale: `Every wizard control is a hard constraint via the planner: question types, difficulty distribution (${guidance.difficultyDistribution}), rigor level (${guidance.rigorLevel}), emphasis areas (${guidance.emphasisAreas.join(", ") || "none"}), required/excluded topics. Each slot is generated with a type-specific prompt and evaluated by a two-layer critic (programmatic rules + LLM judge) with up to two regeneration attempts before drop.`,
    };

    await finishWithResult(assessmentId, result, materialIds, materialTitles, coverage);
    onProgress?.({ stage: "complete" } satisfies GenerationProgressEvent);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown generation error";
    // Best-effort mark-failed. A missing config row here would otherwise
    // throw "no record to update" and hide the ORIGINAL error from the
    // caller. Log and rethrow the real one.
    try {
      await db.assessmentGenerationConfig.update({
        where: { assessmentId },
        data: {
          generationStatus: "FAILED" as GenerationStatus,
          errorMessage: message,
        },
      });
    } catch (updateErr) {
      logger.warn("assessment-generation-v2: could not persist FAILED status", {
        assessmentId,
        originalError: message,
        updateError: updateErr instanceof Error ? updateErr.message : String(updateErr),
      });
    }
    throw error;
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────

async function finishWithResult(
  assessmentId: string,
  result: GeneratedAssessmentResult,
  materialIds: string[],
  materialTitles: string[],
  coverage: unknown
) {
  // Tag pipeline version for observability. Old rows lack it, which is
  // how you distinguish v1-generated from v2-generated assessments.
  const tagged = {
    ...result,
    sourceAttribution: materialTitles,
  } as GeneratedAssessmentResult & { pipelineVersion?: string };
  tagged.pipelineVersion = "v2";

  await db.assessmentGenerationConfig.update({
    where: { assessmentId },
    data: {
      generationStatus: "COMPLETED" as GenerationStatus,
      generationResult: tagged as unknown as object,
      sourceAttribution: materialTitles,
      coverageAnalysis: coverage as unknown as object,
      generatedAt: new Date(),
    },
  });

  // Material graph wiring — same as v1.
  try {
    const { linkAssessmentToMaterials } = await import(
      "@/lib/services/material-graph"
    );
    await linkAssessmentToMaterials(assessmentId, materialIds, { role: "source" });
  } catch (linkErr) {
    logger.warn("v2: failed to record assessment-material links", {
      assessmentId,
      error: linkErr instanceof Error ? linkErr.message : String(linkErr),
    });
  }
}

async function parallelMap<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const worker = async () => {
    while (true) {
      const i = cursor;
      cursor += 1;
      if (i >= items.length) return;
      results[i] = await fn(items[i], i);
    }
  };
  const workers = Array.from(
    { length: Math.min(Math.max(1, concurrency), items.length) },
    () => worker()
  );
  await Promise.all(workers);
  return results;
}

function histogram<T>(items: T[], key: (t: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of items) {
    const k = key(i);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

function coverageLevel(got: number, planned: number): "HIGH" | "MEDIUM" | "LOW" {
  if (planned === 0) return "LOW";
  const ratio = got / planned;
  if (ratio >= 0.9) return "HIGH";
  if (ratio >= 0.65) return "MEDIUM";
  return "LOW";
}

function deriveAssessmentTitle(
  assessmentType: string,
  materialTitles: string[]
): string {
  const typeLabel = assessmentType.charAt(0) + assessmentType.slice(1).toLowerCase();
  return `${typeLabel} — ${materialTitles[0] ?? "Course materials"}`;
}

// Re-export the SlotGenerationResult type used in other modules so callers
// can type-check against it without a deep import.
export type { SlotGenerationResult, QuestionPlan };
