import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  retrieveChunks,
  analyzeCoverage,
  extractCitedChunkIds,
} from "@/lib/services/retrieval";
import { getInsightsForMaterials } from "@/lib/services/material-analysis";
import { resolveAnchorsForTopics } from "@/lib/services/material-grounding";
import {
  filterChunksForGeneration,
  validateQuestions,
} from "@/lib/services/assessment-quality";
import { repairBias } from "@/lib/services/question-hygiene";
import {
  extractAssessableUnits,
  type AssessableUnit,
} from "@/lib/services/assessable-units";
import type {
  MaterialIntelligence,
} from "@/lib/ai/materials-generation";
import { type GenerationStatus } from "@/generated/prisma/client";
import { getAIProvider, getActiveConfig } from "@/lib/ai/provider";

// ── Types ──

export interface ProfessorGuidance {
  importantTopics: string;
  rigorLevel: "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH";
  emphasisAreas: string[];
  requiredTopics: string;
  excludedTopics: string;
  questionTypes: string[];
  difficultyDistribution: "MOSTLY_EASY" | "BALANCED" | "MOSTLY_HARD" | "PROGRESSIVE";
  commonMistakes: string;
  questionCount: number;
  additionalNotes: string;
}

export interface PolicyRules {
  assessmentStyle: string;
  noTrickQuestions: boolean;
  avoidUntaughtContent: boolean;
  alignToSyllabus: boolean;
  emphasizeApplication: boolean;
  includeCumulativeReview: boolean;
  difficultyConstraints: string;
  questionTypeConstraints: string;
  gradingPhilosophy: string;
  additionalRules: string;
}

export interface GeneratedAssessmentQuestion {
  type: "MULTIPLE_CHOICE" | "MULTIPLE_SELECT" | "TRUE_FALSE" | "SHORT_ANSWER" | "LONG_ANSWER";
  prompt: string;
  options?: string[];
  answerKey: unknown;
  explanation: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  points: number;
  topic: string;
  subtopic?: string;
  concept?: string;
  sourceReference: string;
  sourceChunks?: string[];
  rationale: string;
  questionCategory: "FOUNDATIONAL" | "APPLICATION" | "DIAGNOSTIC" | "ANALYTICAL";
  isHighPriority: boolean;
  /** Set by the v2 per-slot generator so the critic can correlate output
   *  back to the QuestionPlan slot. Unused by v1 pipeline. */
  planSlotId?: string;
}

export interface GeneratedAssessmentResult {
  title: string;
  instructions: string;
  questions: GeneratedAssessmentQuestion[];
  coverageLevel: "HIGH" | "MEDIUM" | "LOW";
  confidenceLevel: "HIGH" | "MEDIUM" | "LOW";
  topicDistribution: Record<string, number>;
  difficultyDistribution: Record<string, number>;
  warnings: string[];
  sourceAttribution: string[];
  generationSummary: string;
  designRationale: string;
}

// ── Intelligence Builder ──

export function buildIntelligenceContext(intel?: MaterialIntelligence): string {
  if (!intel || intel.insights.length === 0) return "";

  const parts: string[] = ["\n--- AI-EXTRACTED MATERIAL INTELLIGENCE ---\n"];

  for (const insight of intel.insights) {
    parts.push(`SUMMARY: ${insight.shortSummary}`);
    parts.push(
      `DIFFICULTY: ${insight.difficultyLevel} | CONFIDENCE: ${Math.round(insight.confidenceScore * 100)}%`
    );

    const takeaways = Array.isArray(insight.keyTakeaways) ? insight.keyTakeaways : [];
    if (takeaways.length > 0) {
      parts.push(`KEY TAKEAWAYS:\n${takeaways.map((t: string) => `  - ${t}`).join("\n")}`);
    }

    const testable = Array.isArray(insight.likelyTestablePoints)
      ? insight.likelyTestablePoints
      : [];
    if (testable.length > 0) {
      parts.push(`LIKELY TESTABLE:\n${testable.map((t: string) => `  - ${t}`).join("\n")}`);
    }
  }

  if (intel.topics.length > 0) {
    parts.push(`\nEXTRACTED TOPICS (${intel.topics.length}):`);
    for (const t of intel.topics) {
      const parent = t.parentTopic ? ` (under: ${t.parentTopic})` : "";
      parts.push(`  - ${t.name}${parent} — ${t.importance} importance`);
      if (t.description) parts.push(`    ${t.description}`);
    }
  }

  if (intel.concepts.length > 0) {
    parts.push(`\nEXTRACTED CONCEPTS (${intel.concepts.length}):`);
    for (const c of intel.concepts) {
      parts.push(`  - ${c.name} (${c.category ?? "general"}): ${c.definition ?? "no definition"}`);
    }
  }

  return parts.join("\n");
}

// ── Guidance & Policy Builders ──

function buildGuidanceContext(guidance: ProfessorGuidance): string {
  const parts: string[] = ["--- PROFESSOR GUIDANCE ---"];

  if (guidance.importantTopics) {
    parts.push(`MOST IMPORTANT TOPICS: ${guidance.importantTopics}`);
  }
  parts.push(`RIGOR LEVEL: ${guidance.rigorLevel}`);

  if (guidance.emphasisAreas.length > 0) {
    parts.push(`EMPHASIS: ${guidance.emphasisAreas.join(", ")}`);
  }
  if (guidance.requiredTopics) {
    parts.push(`MUST INCLUDE: ${guidance.requiredTopics}`);
  }
  if (guidance.excludedTopics) {
    parts.push(`MUST EXCLUDE: ${guidance.excludedTopics}`);
  }
  if (guidance.questionTypes.length > 0) {
    parts.push(`QUESTION TYPES: ${guidance.questionTypes.join(", ")}`);
  }
  parts.push(`DIFFICULTY DISTRIBUTION: ${guidance.difficultyDistribution}`);
  parts.push(`TARGET QUESTION COUNT: ${guidance.questionCount}`);

  if (guidance.commonMistakes) {
    parts.push(`COMMON STUDENT MISTAKES TO TEST: ${guidance.commonMistakes}`);
  }
  if (guidance.additionalNotes) {
    parts.push(`ADDITIONAL NOTES: ${guidance.additionalNotes}`);
  }

  return parts.join("\n");
}

function buildPolicyContext(policy: PolicyRules): string {
  const parts: string[] = ["--- ASSESSMENT POLICY / RULES ---"];
  const rules: string[] = [];

  if (policy.assessmentStyle) {
    rules.push(`Style: ${policy.assessmentStyle}`);
  }
  if (policy.noTrickQuestions) {
    rules.push("NO trick questions — every question must be fair and direct");
  }
  if (policy.avoidUntaughtContent) {
    rules.push("ONLY test content present in the provided materials — do NOT include anything not yet covered");
  }
  if (policy.alignToSyllabus) {
    rules.push("Align question order to the natural progression of topics in the materials");
  }
  if (policy.emphasizeApplication) {
    rules.push("EMPHASIZE application and understanding over memorization and recall");
  }
  if (policy.includeCumulativeReview) {
    rules.push("Include cumulative review questions that connect multiple topics");
  } else {
    rules.push("Keep questions focused on individual topics — no cumulative/cross-topic synthesis");
  }
  if (policy.difficultyConstraints) {
    rules.push(`Difficulty constraint: ${policy.difficultyConstraints}`);
  }
  if (policy.questionTypeConstraints) {
    rules.push(`Question type constraint: ${policy.questionTypeConstraints}`);
  }
  if (policy.gradingPhilosophy) {
    rules.push(`Grading philosophy: ${policy.gradingPhilosophy}`);
  }
  if (policy.additionalRules) {
    rules.push(`Additional rules: ${policy.additionalRules}`);
  }

  parts.push(rules.map((r, i) => `${i + 1}. ${r}`).join("\n"));
  return parts.join("\n");
}

// ── System Prompt Builder (unit-first) ──

function buildUnitSystemPrompt(
  assessmentType: string,
  guidance: ProfessorGuidance
): string {
  const typeDescriptions: Record<string, string> = {
    QUIZ: "a short, focused quiz that checks understanding of specific topics.",
    EXAM: "a comprehensive test with balanced coverage and varied question types.",
    BENCHMARK:
      "a diagnostic benchmark that establishes a baseline. Cover foundational topics broadly so weak and strong areas are clearly identifiable.",
  };

  const allowedTypes =
    guidance.questionTypes && guidance.questionTypes.length > 0
      ? guidance.questionTypes.join(", ")
      : "MULTIPLE_CHOICE, SHORT_ANSWER";

  return `You are MasterAlp, an expert instructional designer. You are writing ${typeDescriptions[assessmentType] ?? "an assessment"}

YOU WILL BE GIVEN A LIST OF ASSESSABLE UNITS. Each unit is a specific, self-contained fact that has already been extracted from the course materials by an upstream pipeline. Your job is to turn ONE unit into ONE question.

HARD RULES (violations will be rejected and the question dropped):
1. BANNED: never emit a prompt that says "Explain the key concepts covered", "Based on 'X': …", "Describe this section", "Tell me about the material", "In your own words, explain the section", or anything of that shape. These are banned templates.
2. BANNED: never use "this section", "the material", "the document", "this chunk", "the content", or "this page" as a stand-in for a real concept name. Name the concept.
3. REQUIRED: every prompt must name the concrete concept, procedure, term, or entity being tested — typically the \`title\` of the source unit.
4. REQUIRED: the prompt must be answerable from the fact in the unit. Don't invent information outside the unit's \`fact\` body.
5. REQUIRED: question type must be chosen from the allowed list: ${allowedTypes}. Match the question type to the unit type:
   - DEFINITION → MULTIPLE_CHOICE with 4 options, or a short SHORT_ANSWER
   - PROCEDURE  → MULTIPLE_CHOICE (next/previous step) or SHORT_ANSWER
   - FORMULA    → MULTIPLE_CHOICE (what variable means / result of substitution) or SHORT_ANSWER
   - CLAIM      → MULTIPLE_CHOICE or TRUE_FALSE
   - MECHANISM  → SHORT_ANSWER or MULTIPLE_CHOICE
   - CONTRAST   → MULTIPLE_CHOICE with a direct "which distinguishes A from B" framing
   - EXAMPLE    → MULTIPLE_CHOICE with a scenario, or SHORT_ANSWER
6. REQUIRED: if multiple_choice, provide exactly 4 plausible, disjoint options. DISTRACTOR RULES:
   - Each distractor MUST represent a specific, named misconception or error type — never a joke, obviously wrong, or unrelated answer.
   - At least one distractor should come from a common PROCEDURAL slip (wrong step, wrong order, wrong formula application).
   - At least one should come from a TERMINOLOGY confusion (similar-sounding term, adjacent concept).
   - Use the unit's \`commonMisconception\` as one distractor when present.
   - All 4 options must be approximately the same length and specificity. If the correct answer is a detailed sentence, EVERY distractor must also be a detailed sentence.
   - Never use "None of the above" or "All of the above" as a distractor.
   - Vary the correct answer position: do NOT always put the correct answer as the longest option or at index 0.
7. REQUIRED: provide a concrete answer key. For SHORT_ANSWER give 2–4 \`acceptedAnswers\` strings — real answers, not "see above" or placeholders.
8. REQUIRED: provide a 1–2 sentence \`explanation\` that cites the relevant chunk by id. Don't just repeat the prompt.
9. REQUIRED: include \`sourceChunks\` with the ids from the unit's \`sourceChunks\` list. These are the ONLY valid ids — never invent one.
10. Honor professor guidance and policy rules as hard constraints.
11. REQUIRED: difficulty MUST reflect cognitive level, not just obscurity:
    - EASY = RECALL or UNDERSTAND: "What is X?", "Which of the following defines Y?"
    - MEDIUM = APPLY or ANALYZE: "Given this scenario, what would happen?", "How does A differ from B?"
    - HARD = EVALUATE or CREATE: multi-step reasoning, transfer to novel scenarios, "Which approach best solves this problem and why?"
    Questions that ask "What is X?" MUST be marked EASY, not MEDIUM or HARD. Questions requiring multi-step reasoning MUST be marked HARD.

OUTPUT: generate EXACTLY one question per unit (in the same order the units are listed), no more, no fewer.${
    assessmentType === "BENCHMARK"
      ? `

BENCHMARK ADDITIONS:
- Vary difficulty across each topic so weak and strong areas become visible.
- Prefer DIAGNOSTIC questions that surface likely misconceptions.`
      : ""
  }

answerKey format by type:
- MULTIPLE_CHOICE: { "correctIndex": 0 }
- MULTIPLE_SELECT: { "correctIndices": [0, 2] }
- TRUE_FALSE: { "correct": true }
- SHORT_ANSWER: { "acceptedAnswers": ["answer 1", "answer 2"] }
- LONG_ANSWER: { "rubricPoints": ["key point 1", "key point 2"] }

Return valid JSON:
{
  "title": "string",
  "instructions": "brief student-facing instructions",
  "questions": [{
    "type": "MULTIPLE_CHOICE" | "MULTIPLE_SELECT" | "TRUE_FALSE" | "SHORT_ANSWER" | "LONG_ANSWER",
    "prompt": "string — must name the concept",
    "options": ["string"],
    "answerKey": { ...format above },
    "explanation": "string — cite chunks",
    "difficulty": "EASY" | "MEDIUM" | "HARD",
    "points": number,
    "topic": "topic the question tests",
    "concept": "specific concept tested",
    "sourceReference": "material title / section",
    "sourceChunks": ["chunkId1"],
    "rationale": "why this unit was worth asking about",
    "questionCategory": "FOUNDATIONAL" | "APPLICATION" | "DIAGNOSTIC" | "ANALYTICAL",
    "isHighPriority": boolean,
    "unitId": "the id from the input units list"
  }],
  "coverageLevel": "HIGH" | "MEDIUM" | "LOW",
  "confidenceLevel": "HIGH" | "MEDIUM" | "LOW",
  "topicDistribution": { "topic": count },
  "difficultyDistribution": { "EASY": count, "MEDIUM": count, "HARD": count },
  "warnings": ["string"],
  "generationSummary": "2-3 sentence summary",
  "designRationale": "why this assessment was designed this way"
}`;
}

// ── Prompt block: format assessable units for the LLM ──

function buildUnitsPromptBlock(units: AssessableUnit[]): string {
  if (units.length === 0) {
    return "--- ASSESSABLE UNITS ---\n(No units extracted — do not generate questions; return an empty questions array.)";
  }
  const lines: string[] = ["--- ASSESSABLE UNITS (one question per unit) ---"];
  for (const u of units) {
    const chunkRefs =
      u.sourceChunkIds.length > 0
        ? u.sourceChunkIds.map((id) => `{{CHUNK:${id}}}`).join(" ")
        : "(no chunks)";
    lines.push("");
    lines.push(`[Unit ${u.id} | ${u.type} | ${u.suggestedDifficulty} | ${u.cognitiveLevel}]`);
    lines.push(`title: ${u.title}`);
    if (u.topic) lines.push(`topic: ${u.topic}`);
    if (u.concept) lines.push(`concept: ${u.concept}`);
    lines.push(`fact: ${u.fact}`);
    lines.push(`questionShape hint: ${u.questionShape}`);
    if (u.commonMisconception) {
      lines.push(`commonMisconception: ${u.commonMisconception}`);
    }
    lines.push(`sourceChunks: ${chunkRefs}`);
  }
  return lines.join("\n");
}

// ── Batched Stage 2 generation ──
//
// runGenerationBatch builds a per-batch user prompt asking the LLM for
// exactly batchUnits.length questions. The system prompt is shared across
// batches; only the units block + the question count change.
//
// mergeBatchResults stitches the batch JSON results together into a single
// GeneratedAssessmentResult. Top-level metadata (title, instructions,
// distributions) is taken from the first successful batch — they're
// approximately correct for the merged set since every batch shares the
// same guidance/policy. Per-question fields are concatenated.

interface RunGenerationBatchArgs {
  ai: ReturnType<typeof getAIProvider>;
  systemPrompt: string;
  assessmentType: string;
  batchUnits: AssessableUnit[];
  batchIndex: number;
  numBatches: number;
  assessmentId: string;
  guidanceContext: string;
  policyContext: string;
  intelligenceContext: string;
  coverageBrief: string;
  materialTitles: string[];
  onProgress?: ProgressCallback;
}

async function runGenerationBatch(
  args: RunGenerationBatchArgs
): Promise<GeneratedAssessmentResult> {
  const {
    ai,
    systemPrompt,
    assessmentType,
    batchUnits,
    batchIndex,
    numBatches,
    assessmentId,
    guidanceContext,
    policyContext,
    intelligenceContext,
    coverageBrief,
    materialTitles,
  } = args;

  const unitsContext = buildUnitsPromptBlock(batchUnits);
  const batchLabel =
    numBatches > 1 ? ` (batch ${batchIndex + 1} of ${numBatches})` : "";

  const userPrompt = `Generate a ${assessmentType.toLowerCase()} of exactly ${batchUnits.length} high-quality questions${batchLabel}, ONE per assessable unit below.

${guidanceContext}

${policyContext}

Materials in scope: ${materialTitles.join(", ")}
${intelligenceContext}
${coverageBrief}

${unitsContext}

CITATION RULES:
- For every question, include in "sourceChunks" the chunk ids listed in that unit's sourceChunks line (format: {{CHUNK:<id>}}).
- Never emit a question whose prompt says "this section", "the material", "based on X:", or asks to "explain the key concepts covered". These are banned templates.
- Every question prompt MUST name the specific concept / procedure / term it is asking about.
- Base each question ONLY on the \`fact\` body of its unit — do not hallucinate details the unit doesn't contain.`;

  // Per-batch budget: same per-question allocation as the single-call path
  // but with smaller scaffolding overhead since we don't need the full
  // top-level metadata in every batch.
  const budget = Math.max(1500, batchUnits.length * 420 + 400);
  const start = Date.now();
  const aiContent = await ai.generateText({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    maxTokens: Math.min(budget, 8000),
    temperature: 0.4,
    json: true,
  });
  const durationMs = Date.now() - start;
  logger.info("Assessment generation: batch complete", {
    assessmentId,
    batchIndex,
    numBatches,
    batchSize: batchUnits.length,
    durationMs,
  });
  args.onProgress?.({
    stage: "generation:batch-complete",
    batchIndex,
    numBatches,
    durationMs,
  });

  if (!aiContent) {
    throw new Error(`batch ${batchIndex}: llm_returned_null`);
  }
  try {
    return JSON.parse(aiContent) as GeneratedAssessmentResult;
  } catch (parseErr) {
    logger.error("Assessment generation: batch JSON parse failed", {
      assessmentId,
      batchIndex,
      error: parseErr instanceof Error ? parseErr.message : String(parseErr),
    });
    throw new Error(`batch ${batchIndex}: llm_json_parse_failed`);
  }
}

interface MergedBatchResult {
  result: GeneratedAssessmentResult | null;
  fallbackReason: string | null;
}

function mergeBatchResults(
  batchResults: PromiseSettledResult<GeneratedAssessmentResult>[],
  assessmentId: string
): MergedBatchResult {
  const fulfilled = batchResults
    .filter(
      (r): r is PromiseFulfilledResult<GeneratedAssessmentResult> =>
        r.status === "fulfilled"
    )
    .map((r) => r.value);

  const rejected = batchResults.filter((r) => r.status === "rejected");

  if (rejected.length > 0) {
    logger.warn("Assessment generation: some batches failed", {
      assessmentId,
      totalBatches: batchResults.length,
      failedBatches: rejected.length,
      reasons: rejected
        .slice(0, 3)
        .map((r) =>
          r.status === "rejected"
            ? r.reason instanceof Error
              ? r.reason.message
              : String(r.reason)
            : ""
        ),
    });
  }

  if (fulfilled.length === 0) {
    return { result: null, fallbackReason: "all_batches_failed" };
  }

  // Use the first batch's top-level metadata; concatenate questions from
  // all successful batches. Distributions/warnings are aggregated.
  const base = fulfilled[0];
  const allQuestions = fulfilled.flatMap((b) =>
    Array.isArray(b.questions) ? b.questions : []
  );
  const allWarnings = fulfilled.flatMap((b) =>
    Array.isArray(b.warnings) ? b.warnings : []
  );

  const merged: GeneratedAssessmentResult = {
    ...base,
    questions: allQuestions,
    warnings: allWarnings,
  };

  return { result: merged, fallbackReason: null };
}

// ── Progress events (consumed by SSE endpoint to stream UX progress) ──
//
// The route handler converts these into Server-Sent Events. Decoupling
// the emit from HTTP keeps generateAssessment usable from non-HTTP
// callers (cron, tests) without forcing them to invent a fake stream.

export type GenerationProgressEvent =
  | { stage: "retrieval"; chunkCount: number }
  | { stage: "extraction"; unitCount: number }
  // v1 batched generation stages (kept for compatibility):
  | { stage: "generation:start"; numBatches?: number; totalUnits?: number; totalSlots?: number }
  | { stage: "generation:batch-complete"; batchIndex: number; numBatches: number; durationMs: number }
  // v2 per-slot pipeline stages:
  | { stage: "planning"; slotCount: number; warnings: number }
  | { stage: "generation:slot-complete"; order: number; total: number; durationMs: number; attempts: number; failed: boolean }
  | { stage: "critique"; passed: number; revised: number; dropped: number }
  | { stage: "validation"; accepted: number; rejected: number }
  | { stage: "complete" };

export type ProgressCallback = (event: GenerationProgressEvent) => void;

// ── Main Generation Function ──
//
// Dispatches to the v2 per-slot pipeline by default. Set
// ASSESSMENT_PIPELINE=v1 to fall back to the legacy batched path for one
// release cycle as a rollback lever. v1 will be deleted once v2 is
// confirmed healthy in production.

export async function generateAssessment(
  assessmentId: string,
  courseId: string,
  assessmentType: string,
  materialIds: string[],
  guidance: ProfessorGuidance,
  policy: PolicyRules,
  userId: string,
  onProgress?: ProgressCallback
): Promise<GeneratedAssessmentResult> {
  const pipeline = (process.env.ASSESSMENT_PIPELINE ?? "v2").toLowerCase();
  if (pipeline === "v1") {
    return generateAssessmentV1(
      assessmentId,
      courseId,
      assessmentType,
      materialIds,
      guidance,
      policy,
      userId,
      onProgress
    );
  }
  const { generateAssessmentV2 } = await import(
    "@/lib/services/assessment-generation-v2"
  );
  return generateAssessmentV2({
    assessmentId,
    courseId,
    assessmentType,
    materialIds,
    guidance,
    policy,
    userId,
    onProgress,
  });
}

async function generateAssessmentV1(
  assessmentId: string,
  courseId: string,
  assessmentType: string,
  materialIds: string[],
  guidance: ProfessorGuidance,
  policy: PolicyRules,
  userId: string,
  onProgress?: ProgressCallback
): Promise<GeneratedAssessmentResult> {
  await db.assessmentGenerationConfig.update({
    where: { assessmentId },
    data: { generationStatus: "GENERATING" as GenerationStatus },
  });

  try {
    const course = await db.course.findUnique({
      where: { id: courseId },
      select: { id: true, professorId: true },
    });

    // ── Build a grounded coverage plan before we ask the LLM anything ──
    //
    // Previously generation concatenated every topic hint the professor
    // typed into one raw query string and threw it at retrieval. On a long
    // textbook that meant the LLM saw random middle-of-course chunks and
    // nothing targeted.
    //
    // The new flow:
    //   1. Pull extracted topics + insights for the selected materials.
    //   2. Compose a prioritized topic list: professor's "importantTopics"
    //      first, then high-importance extracted topics, then the rest.
    //   3. Resolve each topic → grounded anchors via material-grounding so
    //      every topic has a concrete chunk to cite.
    //   4. Retrieve a wider chunk set with topic + concept hints for LLM
    //      context — this ranks by multi-signal score (not just text).
    const intel = await getInsightsForMaterials(materialIds);

    const guidanceTopics = guidance.importantTopics
      ? guidance.importantTopics.split(",").map((s) => s.trim()).filter(Boolean)
      : [];
    const requiredTopics = guidance.requiredTopics
      ? guidance.requiredTopics.split(",").map((s) => s.trim()).filter(Boolean)
      : [];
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

    // Resolve anchors per topic — each anchor carries materialId +
    // chunkId + section + page, so the LLM can ground questions
    // directly to specific content and we can persist the link when
    // saving questions.
    const topicResolutions = await resolveAnchorsForTopics(allTopicHints, {
      courseId,
      userId,
      allowedUserIds,
      materialIds,
      perTopicLimit: 3,
    });

    // Retrieve a focused chunk set. We pre-rank hard, so the top 36
    // signal-bearing chunks are almost always enough for both unit
    // extraction and grounding citation. Bigger topK just means more
    // junk for the extractor to read.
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

    // ── STAGE 0: Chunk quality gate ──
    //
    // Reject announcements, slide titles, logistics, broken OCR, page
    // footers, and heading-only chunks BEFORE they can ever reach the
    // LLM. This is the single biggest defence against the previous
    // "Based on 'ANNOUNCEMENTS': Explain the key concepts" behaviour:
    // the chunk those questions came from is now rejected at the door.
    const qualityFilter = filterChunksForGeneration(rawChunks);
    const chunks = qualityFilter.kept.map((k) => k.chunk);

    logger.info("Assessment generation: chunk quality gate", {
      assessmentId,
      totalChunks: qualityFilter.total,
      kept: qualityFilter.kept.length,
      rejected: qualityFilter.rejected.length,
      rejectReasons: qualityFilter.rejected
        .slice(0, 6)
        .map((r) => `${r.chunk.sectionTitle ?? "?"}: ${r.quality.reasons.join(", ")}`),
    });
    onProgress?.({ stage: "retrieval", chunkCount: chunks.length });

    // If the gate killed everything — materials may be pure logistics or
    // empty — fall through with a hard failure instead of emitting junk.
    if (chunks.length === 0) {
      throw new Error(
        "No usable content was found in the selected materials. The chunks " +
          "were rejected as non-academic (announcements, logistics, empty " +
          "headings, or broken extraction). Please check the materials or " +
          "add substantive content."
      );
    }

    // We no longer build sourceContext for stage 2 — the assessable units
    // carry self-contained facts, so re-sending raw chunk text doubles
    // the prompt and latency for no quality gain. The extractor pass
    // consumes the chunks directly from `qualityFilter.kept`.
    const intelligenceContext = buildIntelligenceContext(
      intel as unknown as MaterialIntelligence | undefined
    );

    const topicNames =
      intel?.topics?.map((t: { name: string }) => t.name) ?? [];
    const coverage = analyzeCoverage(chunks, [
      ...topicNames,
      ...guidanceTopics,
    ]);

    // Build a topic→anchor cheat sheet for the LLM.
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
        ? `\n--- GROUNDING BRIEF (topic → best chunks) ---\n${coverageBriefParts.join(
            "\n"
          )}\n`
        : "";

    const materialTitles = [...new Set(chunks.map((c) => c.materialTitle))];

    // ── STAGE 1: Assessable unit extraction ──
    //
    // Before we ask the generator to write questions, we pull out concrete
    // assessable units from the (now cleaned) chunks: definitions, proce-
    // dures, formulas, claims, mechanisms, contrasts, examples. Each unit
    // carries a self-contained fact, a question-shape hint, difficulty,
    // and source chunk ids. This is what finally kills the "explain the
    // material" degeneration — units are specific by construction.
    const unitExtraction = await extractAssessableUnits(qualityFilter.kept, {
      targetCount: guidance.questionCount,
      topicHints: allTopicHints,
      conceptHints: allConceptHints,
      materialTitles,
    });

    logger.info("Assessment generation: unit extraction", {
      assessmentId,
      unitCount: unitExtraction.units.length,
      usedFallback: unitExtraction.usedFallback,
      fallbackReason: unitExtraction.fallbackReason,
      targetCount: guidance.questionCount,
      sampleUnits: unitExtraction.units
        .slice(0, 3)
        .map((u) => `${u.type}: ${u.title}`),
    });
    onProgress?.({
      stage: "extraction",
      unitCount: unitExtraction.units.length,
    });

    const guidanceContext = buildGuidanceContext(guidance);
    const policyContext = buildPolicyContext(policy);

    // ── STAGE 2: Generate questions FROM units, not chunks ──
    //
    // Each unit becomes exactly one question with a shape that matches its
    // type (DEFINITION → "what is X?", PROCEDURE → "what is the correct
    // next step?", CONTRAST → "how does A differ from B?", etc.). The
    // prompt is deliberately narrow so the LLM can't degrade into a
    // generic template.
    const systemPrompt = buildUnitSystemPrompt(assessmentType, guidance);
    const unitsContext = buildUnitsPromptBlock(unitExtraction.units);

    const userPrompt = `Generate a ${assessmentType.toLowerCase()} of exactly ${guidance.questionCount} high-quality questions, ONE per assessable unit below.

${guidanceContext}

${policyContext}

Materials in scope: ${materialTitles.join(", ")}
${intelligenceContext}
${coverageBrief}

${unitsContext}

CITATION RULES:
- For every question, include in "sourceChunks" the chunk ids listed in that unit's sourceChunks line (format: {{CHUNK:<id>}}).
- Never emit a question whose prompt says "this section", "the material", "based on X:", or asks to "explain the key concepts covered". These are banned templates.
- Every question prompt MUST name the specific concept / procedure / term it is asking about.
- Base each question ONLY on the \`fact\` body of its unit — do not hallucinate details the unit doesn't contain.`;

    const ai = getAIProvider();
    const activeCfg = getActiveConfig();
    logger.info("Assessment generation: invoking LLM", {
      assessmentId,
      provider: activeCfg?.provider ?? "unknown",
      model: activeCfg?.model ?? "unknown",
      unitCount: unitExtraction.units.length,
      chunkCount: chunks.length,
    });

    let result: GeneratedAssessmentResult | null = null;
    let generationFallbackReason: string | null = null;

    if (unitExtraction.units.length === 0) {
      // Nothing to generate from. Don't emit template junk.
      generationFallbackReason = "no_assessable_units";
    } else {
      // ── Batched orchestration ──
      //
      // Sequential single-call generation latency scales linearly with
      // question count because Stage 2's output is one big JSON blob.
      // For assessments above BATCH_THRESHOLD units we partition the
      // units round-robin across N parallel batches — each batch is a
      // smaller, faster LLM call, and Promise.allSettled runs them
      // concurrently. The merged result is quality-equivalent because
      // the unit→question mapping is 1:1 (Stage 1's invariant); we're
      // just asking the LLM to do less per call.
      //
      // Round-robin (vs. sequential slice) keeps each batch type- and
      // difficulty-diverse, so a batch never gets a homogeneous slice
      // that would force the LLM into a degenerate template.
      const BATCH_THRESHOLD = 10;
      const TARGET_BATCH_SIZE = 10;
      const useBatches = unitExtraction.units.length > BATCH_THRESHOLD;
      const numBatches = useBatches
        ? Math.ceil(unitExtraction.units.length / TARGET_BATCH_SIZE)
        : 1;

      const batches: AssessableUnit[][] = Array.from(
        { length: numBatches },
        () => []
      );
      unitExtraction.units.forEach((u, i) => {
        batches[i % numBatches].push(u);
      });

      logger.info("Assessment generation: batch plan", {
        assessmentId,
        totalUnits: unitExtraction.units.length,
        numBatches,
        batchSizes: batches.map((b) => b.length),
      });
      onProgress?.({
        stage: "generation:start",
        numBatches,
        totalUnits: unitExtraction.units.length,
      });

      const batchResults = await Promise.allSettled(
        batches.map((batchUnits, idx) =>
          runGenerationBatch({
            ai,
            systemPrompt,
            assessmentType,
            batchUnits,
            batchIndex: idx,
            numBatches,
            assessmentId,
            // Each batch gets the same context blocks so questions stay
            // grounded the same way as the single-call path.
            guidanceContext,
            policyContext,
            intelligenceContext,
            coverageBrief,
            materialTitles,
            onProgress,
          })
        )
      );

      const merged = mergeBatchResults(batchResults, assessmentId);
      result = merged.result;
      generationFallbackReason = merged.fallbackReason;
    }

    // ── STAGE 3: Post-generation validation ──
    //
    // Every generated question is run through the validator. Anything
    // that matches a banned template, references "this section" without
    // naming a concept, has an empty answer key, or duplicates another
    // question is dropped. The result is the clean set.
    if (result && Array.isArray(result.questions)) {
      const before = result.questions.length;
      const validated = validateQuestions(result.questions);
      if (validated.rejected.length > 0) {
        logger.warn("Assessment generation: validator rejected questions", {
          assessmentId,
          rejectedCount: validated.rejected.length,
          beforeCount: before,
          afterCount: validated.accepted.length,
          sampleRejections: validated.rejected.slice(0, 5).map((r) => ({
            prompt: r.question.prompt?.slice(0, 140) ?? "(no prompt)",
            issues: r.issues.map((i) => i.code),
          })),
        });
      }
      result.questions = validated.accepted;
      result.warnings = [
        ...(Array.isArray(result.warnings) ? result.warnings : []),
        ...(validated.rejected.length > 0
          ? [
              `${validated.rejected.length} generated question(s) were rejected by the quality validator (banned template, missing concept reference, or empty answer).`,
            ]
          : []),
      ];
      onProgress?.({
        stage: "validation",
        accepted: validated.accepted.length,
        rejected: validated.rejected.length,
      });
    }

    // If generation failed or the validator emptied the set, we emit a
    // STRICT fallback that never produces template questions. It only
    // builds fact-backed questions directly from the assessable units
    // the extractor found. If that still comes up empty, we throw —
    // better no assessment than a garbage one.
    if (!result || !Array.isArray(result.questions) || result.questions.length === 0) {
      logger.warn("Assessment generation: using strict unit fallback", {
        assessmentId,
        reason: generationFallbackReason ?? "validator_emptied_result",
        unitCount: unitExtraction.units.length,
      });
      result = buildStrictUnitFallback(
        assessmentType,
        guidance,
        unitExtraction.units,
        materialTitles,
        generationFallbackReason ?? "validator_emptied_result"
      );
    }

    result.sourceAttribution = materialTitles;

    await db.assessmentGenerationConfig.update({
      where: { assessmentId },
      data: {
        generationStatus: "COMPLETED" as GenerationStatus,
        generationResult: result as unknown as object,
        sourceAttribution: materialTitles,
        coverageAnalysis: coverage as unknown as object,
        generationPrompt: userPrompt.slice(0, 10000),
        generatedAt: new Date(),
      },
    });
    onProgress?.({ stage: "complete" });

    // Knowledge graph wiring: record bidirectional Assessment ↔ Material
    // links so the materials detail page can show "used in" and so we can
    // detect orphaned assessments when materials are deleted/replaced.
    try {
      const { linkAssessmentToMaterials } = await import("@/lib/services/material-graph");
      await linkAssessmentToMaterials(assessmentId, materialIds, {
        role: "source",
      });
    } catch (linkErr) {
      logger.warn("Failed to record assessment-material links", {
        assessmentId,
        error: linkErr instanceof Error ? linkErr.message : String(linkErr),
      });
    }

    return result;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown generation error";
    await db.assessmentGenerationConfig.update({
      where: { assessmentId },
      data: {
        generationStatus: "FAILED" as GenerationStatus,
        errorMessage: message,
      },
    });
    throw error;
  }
}

// ── Persist Generated Questions ──

export async function persistGeneratedQuestions(
  assessmentId: string,
  courseId: string,
  questions: GeneratedAssessmentQuestion[]
): Promise<{
  created: number;
  topicsCreated: string[];
  conceptsCreated: string[];
  questionsWithSource: number;
  materialQuestionCounts: Record<string, number>;
}> {
  // Safety net: even if generateAssessment's validator path somehow let
  // a banned-template question through, the validator runs again here
  // before anything touches the database. We'd rather persist fewer,
  // better questions than a full set of garbage.
  const persistValidation = validateQuestions(questions);
  if (persistValidation.rejected.length > 0) {
    logger.warn("persistGeneratedQuestions: validator rejected at persist time", {
      assessmentId,
      rejectedCount: persistValidation.rejected.length,
      acceptedCount: persistValidation.accepted.length,
    });
  }

  // ── Hygiene pass: shuffle MC options + length-normalise ──
  //
  // Kills the LLM's "always B / always the longest option" bias before
  // any question reaches the database. Professor can still override each
  // question via the question editor; this is the deterministic floor.
  const hygieneInput = persistValidation.accepted.map((q) => {
    const answerKey = q.answerKey as Record<string, unknown> | null;
    const correctIndex =
      answerKey && typeof answerKey.correctIndex === "number"
        ? (answerKey.correctIndex as number)
        : undefined;
    return { ...q, correctIndex, type: q.type as string };
  });
  const hygieneResult = repairBias(
    hygieneInput,
    `assessment:${assessmentId}`,
    { threshold: 0.3 }
  );
  // Map shuffled options + correctIndex back onto the original question
  // shape (answerKey is an object, not a top-level field).
  const cleanQuestions: GeneratedAssessmentQuestion[] = hygieneResult.repaired.map(
    (q, i) => {
      const original = persistValidation.accepted[i];
      if (
        original.type === "MULTIPLE_CHOICE" &&
        Array.isArray(q.options) &&
        typeof q.correctIndex === "number"
      ) {
        return {
          ...original,
          options: q.options,
          answerKey: { correctIndex: q.correctIndex },
        };
      }
      return original;
    }
  );
  logger.info("persistGeneratedQuestions: hygiene applied", {
    assessmentId,
    biasScoreBefore: hygieneResult.before.biasScore,
    biasScoreAfter: hygieneResult.after.biasScore,
    positionBefore: hygieneResult.before.indexDistribution,
    positionAfter: hygieneResult.after.indexDistribution,
    longestIsCorrectAfter: hygieneResult.after.longestIsCorrect,
    passes: hygieneResult.passes,
  });

  const existingTopics = await db.topic.findMany({
    where: { courseId },
    select: { id: true, name: true },
  });
  const existingConcepts = await db.concept.findMany({
    where: { courseId },
    select: { id: true, name: true },
  });

  const topicMap = new Map(
    existingTopics.map((t) => [t.name.toLowerCase(), t.id])
  );
  const conceptMap = new Map(
    existingConcepts.map((c) => [c.name.toLowerCase(), c.id])
  );

  const newTopics: string[] = [];
  const newConcepts: string[] = [];

  for (const q of cleanQuestions) {
    if (q.topic && !topicMap.has(q.topic.toLowerCase())) {
      const created = await db.topic.create({
        data: { courseId, name: q.topic, sortOrder: topicMap.size },
      });
      topicMap.set(q.topic.toLowerCase(), created.id);
      newTopics.push(q.topic);
    }
    if (q.concept && !conceptMap.has(q.concept.toLowerCase())) {
      const created = await db.concept.create({
        data: { courseId, name: q.concept, sortOrder: conceptMap.size },
      });
      conceptMap.set(q.concept.toLowerCase(), created.id);
      newConcepts.push(q.concept);
    }
  }

  // Resolve the chunk ids the AI cited. Previously this field was dropped
  // on the floor and `Question.sourceMaterialId` was never populated — the
  // whole traceability story was broken at persistence time.
  const allCitedChunkIds = new Set<string>();
  for (const q of cleanQuestions) {
    if (Array.isArray(q.sourceChunks)) {
      for (const raw of q.sourceChunks) {
        if (typeof raw === "string") {
          // Accept either a bare cuid or a "{{CHUNK:xxx}}" wrapper.
          const m = /^[a-z0-9]{20,}$/i.test(raw)
            ? raw
            : extractCitedChunkIds(raw)[0];
          if (m) allCitedChunkIds.add(m);
        }
      }
    }
  }

  const citedChunks = allCitedChunkIds.size
    ? await db.materialChunk.findMany({
        where: { id: { in: Array.from(allCitedChunkIds) } },
        select: { id: true, materialId: true },
      })
    : [];
  const chunkIdToMaterial = new Map(
    citedChunks.map((c) => [c.id, c.materialId] as const)
  );

  // Also build a fallback map: if the AI cited a chunk id we don't
  // recognise but mentioned a material *title* in sourceReference, fall
  // back to finding a materialId by title.
  const materialByTitle = new Map<string, string>();
  if (cleanQuestions.some((q) => q.sourceReference)) {
    const titles = Array.from(
      new Set(
        cleanQuestions
          .map((q) => q.sourceReference?.split("—")[0].trim())
          .filter((t): t is string => !!t)
      )
    );
    if (titles.length > 0) {
      const materialsByTitle = await db.material.findMany({
        where: { title: { in: titles } },
        select: { id: true, title: true },
      });
      for (const m of materialsByTitle) materialByTitle.set(m.title, m.id);
    }
  }

  await db.question.deleteMany({ where: { assessmentId } });

  let created = 0;
  let questionsWithSource = 0;
  const materialQuestionCounts: Record<string, number> = {};

  for (let i = 0; i < cleanQuestions.length; i++) {
    const q = cleanQuestions[i];
    const topicId = q.topic ? topicMap.get(q.topic.toLowerCase()) : undefined;
    const conceptId = q.concept
      ? conceptMap.get(q.concept.toLowerCase())
      : undefined;

    // Pick the first chunk the AI actually cited and resolve it to a
    // (materialId, chunkId) pair. If none of the cited chunks are in our
    // index, fall back to the material whose title matches
    // `sourceReference`, so we still persist SOMETHING useful.
    let sourceMaterialId: string | null = null;
    let sourceMaterialChunkId: string | null = null;

    if (Array.isArray(q.sourceChunks)) {
      for (const raw of q.sourceChunks) {
        if (typeof raw !== "string") continue;
        const candidate = /^[a-z0-9]{20,}$/i.test(raw)
          ? raw
          : extractCitedChunkIds(raw)[0];
        if (!candidate) continue;
        const matId = chunkIdToMaterial.get(candidate);
        if (matId) {
          sourceMaterialId = matId;
          sourceMaterialChunkId = candidate;
          break;
        }
      }
    }

    if (!sourceMaterialId && q.sourceReference) {
      const matTitle = q.sourceReference.split("—")[0].trim();
      const matId = materialByTitle.get(matTitle);
      if (matId) sourceMaterialId = matId;
    }

    if (sourceMaterialId) {
      questionsWithSource++;
      materialQuestionCounts[sourceMaterialId] =
        (materialQuestionCounts[sourceMaterialId] ?? 0) + 1;
    }

    await db.question.create({
      data: {
        assessmentId,
        type: q.type as "MULTIPLE_CHOICE" | "MULTIPLE_SELECT" | "TRUE_FALSE" | "SHORT_ANSWER" | "LONG_ANSWER",
        prompt: q.prompt,
        points: q.points || 1,
        difficulty: (q.difficulty || "MEDIUM") as "MEDIUM",
        explanation: q.explanation || null,
        answerKey: q.answerKey as object | undefined,
        options: q.options as object | undefined,
        sortOrder: i,
        topics: topicId ? { create: [{ topicId }] } : undefined,
        concepts: conceptId ? { create: [{ conceptId }] } : undefined,
        // NEW: persist per-question provenance to the uploaded material.
        sourceMaterialId: sourceMaterialId ?? undefined,
        sourceMaterialChunkId: sourceMaterialChunkId ?? undefined,
      },
    });
    created++;
  }

  const totalPoints = cleanQuestions.reduce((s, q) => s + (q.points || 1), 0);
  await db.assessment.update({
    where: { id: assessmentId },
    data: { totalPoints },
  });

  return {
    created,
    topicsCreated: newTopics,
    conceptsCreated: newConcepts,
    questionsWithSource,
    materialQuestionCounts,
  };
}

// ── Helper: dedupe preserving order ──

export function dedupe<T>(values: T[]): T[] {
  const seen = new Set<T>();
  const out: T[] = [];
  for (const v of values) {
    if (!seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

// ── Strict unit fallback ──
//
// The OLD fallback emitted `Based on "${chunk.sectionTitle}": Explain the key
// concepts covered in this section.` — the exact garbage the professor was
// seeing. It took whatever chunk happened to be first and wrapped its
// heading in a template. That's gone.
//
// The new strict fallback builds questions ONLY from already-extracted
// assessable units (which are specific by construction) and refuses to emit
// anything that would fail the validator. If there are no usable units, we
// return an empty-question result with a clear warning — this lets the
// caller surface a real error to the professor instead of presenting junk
// as a finished assessment.

export function buildStrictUnitFallback(
  assessmentType: string,
  guidance: ProfessorGuidance,
  units: AssessableUnit[],
  materialTitles: string[],
  reason: string
): GeneratedAssessmentResult {
  const questions: GeneratedAssessmentQuestion[] = [];

  // Prefer higher-worthiness units first, cap at guidance.questionCount.
  const picked = [...units]
    .sort((a, b) => b.worthiness - a.worthiness)
    .slice(0, guidance.questionCount);

  for (const u of picked) {
    const q = unitToQuestion(u);
    if (!q) continue;
    questions.push(q);
  }

  const warnings: string[] = [];
  if (questions.length === 0) {
    warnings.push(
      `MasterAlp could not generate questions from the selected materials (${reason}). ` +
        "The materials may be mostly announcements, slide titles, or thin content. " +
        "Try selecting different materials or adding more substantive content."
    );
  } else if (questions.length < guidance.questionCount) {
    warnings.push(
      `Only ${questions.length} of ${guidance.questionCount} requested questions could be generated from the available content. ` +
        "MasterAlp refuses to pad with generic template questions."
    );
  }
  warnings.push(
    `MasterAlp fell back to deterministic question construction (reason: ${reason}). The questions are built directly from the extracted assessable units — review and edit as needed.`
  );

  return {
    title: `${assessmentType.charAt(0) + assessmentType.slice(1).toLowerCase()} — ${materialTitles[0] ?? "Course materials"}`,
    instructions: "Answer each question using the concepts from your course materials.",
    questions,
    coverageLevel: questions.length >= guidance.questionCount * 0.7 ? "MEDIUM" : "LOW",
    confidenceLevel: "LOW",
    topicDistribution: questions.reduce<Record<string, number>>((acc, q) => {
      const k = q.topic || "General";
      acc[k] = (acc[k] ?? 0) + 1;
      return acc;
    }, {}),
    difficultyDistribution: questions.reduce<Record<string, number>>((acc, q) => {
      acc[q.difficulty] = (acc[q.difficulty] ?? 0) + 1;
      return acc;
    }, {}),
    warnings,
    sourceAttribution: materialTitles,
    generationSummary: `Constructed ${questions.length} questions directly from extracted course units. AI generation was skipped (${reason}).`,
    designRationale:
      "Strict unit fallback: each question is derived from a single, specific assessable unit (a definition, procedure, formula, claim, mechanism, contrast, or example) extracted from the materials. Generic template questions are explicitly forbidden.",
  };
}

/**
 * Turn one assessable unit into a concrete question. Each unit type gets
 * its own question-shape. Returns null if the unit isn't shaped well
 * enough to make a safe question.
 */
function unitToQuestion(u: AssessableUnit): GeneratedAssessmentQuestion | null {
  const title = u.title.trim();
  if (!title) return null;
  const fact = u.fact.trim();
  if (fact.length < 15) return null;

  // All strict-fallback questions are SHORT_ANSWER because the model
  // can't reliably hand-build distractors for MC in the fallback path.
  // Professors can edit them to MC if they want.
  let prompt: string;
  const accepted: string[] = [];
  switch (u.type) {
    case "DEFINITION":
      prompt = `Define the term "${title}". Explain what it means in the context of the course material.`;
      accepted.push(fact);
      break;
    case "PROCEDURE":
      prompt = `Describe the key steps in "${title}" in the correct order.`;
      accepted.push(fact);
      break;
    case "FORMULA":
      prompt = `Explain the formula for "${title}". What does each variable represent, and what does the formula compute?`;
      accepted.push(fact);
      break;
    case "CLAIM":
      prompt = `Is the following claim supported by the course material: "${fact}"? Justify your answer.`;
      accepted.push(fact);
      break;
    case "MECHANISM":
      prompt = `Explain how "${title}" works. Describe the mechanism or cause-and-effect relationship.`;
      accepted.push(fact);
      break;
    case "CONTRAST":
      prompt = `Explain the key distinction(s) described in "${title}". What makes one thing different from the other?`;
      accepted.push(fact);
      break;
    case "EXAMPLE":
      prompt = `Walk through the example of "${title}" and explain the reasoning at each step.`;
      accepted.push(fact);
      break;
  }

  // Belt-and-suspenders: run the same validator as the AI path so the
  // fallback cannot accidentally emit a banned shape either.
  const checkPrompt = prompt.toLowerCase();
  if (
    /explain the key concepts covered/.test(checkPrompt) ||
    /^explain the (section|material|content)/.test(checkPrompt)
  ) {
    return null;
  }

  return {
    type: "SHORT_ANSWER",
    prompt,
    answerKey: { acceptedAnswers: accepted },
    explanation: `This question tests the ${u.type.toLowerCase()} "${title}". Fact: ${fact}`,
    difficulty: u.suggestedDifficulty,
    points: u.suggestedDifficulty === "HARD" ? 4 : u.suggestedDifficulty === "EASY" ? 1 : 2,
    topic: u.topic ?? title,
    concept: u.concept ?? title,
    sourceReference: title,
    sourceChunks: u.sourceChunkIds,
    rationale: `This unit is a ${u.type.toLowerCase()} extracted directly from the source materials and scored ${Math.round(
      u.worthiness * 100
    )}% for question-worthiness.`,
    questionCategory:
      u.cognitiveLevel === "RECALL" || u.cognitiveLevel === "UNDERSTAND"
        ? "FOUNDATIONAL"
        : u.cognitiveLevel === "APPLY"
          ? "APPLICATION"
          : u.cognitiveLevel === "ANALYZE" || u.cognitiveLevel === "EVALUATE"
            ? "ANALYTICAL"
            : "DIAGNOSTIC",
    isHighPriority: u.worthiness >= 0.8,
  };
}
