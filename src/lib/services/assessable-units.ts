import { logger } from "@/lib/logger";
import {
  getAIProvider,
  getCheapAIProvider,
  getGenerationAIProvider,
  type AIProvider,
} from "@/lib/ai/provider";
import type { RetrievedChunk } from "@/lib/services/retrieval";
import type { ScoredChunk } from "@/lib/services/assessment-quality";

// ───────────────────────────────────────────────────────────────────────────
//  assessable-units.ts
//
//  Two-stage assessment generation — STAGE 1.
//  ─────────────────────────────────────────
//  Before we ever ask an LLM to write a question, we run an extraction pass
//  over the quality-filtered chunks and pull out concrete ASSESSABLE UNITS:
//
//    • DEFINITION: a named concept and its meaning
//    • PROCEDURE: a multi-step process or algorithm
//    • FORMULA: a mathematical relationship or rule
//    • CLAIM: an assertion the student should be able to justify
//    • MECHANISM: a cause/effect explanation
//    • CONTRAST: a distinction between two named things
//    • EXAMPLE: a worked example tied to a concept
//
//  Each unit carries a short title, a fact body, a question-shape hint, the
//  source chunk ids, and a question-worthiness score.
//
//  The *generator* then asks the LLM to produce exactly one question per
//  unit, with the appropriate shape (definition → "what is X?", procedure →
//  "what happens in step N?", contrast → "how do A and B differ?").
//
//  This is the step that finally kills the "Based on 'MEMORY': Explain the
//  key concepts covered in this section" behaviour — units are specific by
//  construction, so the downstream prompt can't degrade into a template.
// ───────────────────────────────────────────────────────────────────────────

export type AssessableUnitType =
  | "DEFINITION"
  | "PROCEDURE"
  | "FORMULA"
  | "CLAIM"
  | "MECHANISM"
  | "CONTRAST"
  | "EXAMPLE";

export interface AssessableUnit {
  /** Cheap client-side id so generator can reference it. */
  id: string;
  type: AssessableUnitType;
  /** Short label — e.g. "Program counter", "Stack push in MIPS". */
  title: string;
  /** Self-contained fact body the question will be built from. Plain text,
   *  safe to embed in the generation prompt. */
  fact: string;
  /** Natural question-shape hint for the generator. */
  questionShape: string;
  /** Topic hint from upstream. */
  topic?: string;
  /** Concept hint from upstream. */
  concept?: string;
  /** Chunks this unit was extracted from. Used to set Question.sourceChunks. */
  sourceChunkIds: string[];
  /** 0–1 score of how likely this unit is to produce a strong question. */
  worthiness: number;
  /** Suggested difficulty (still professor-overridable via policy). */
  suggestedDifficulty: "EASY" | "MEDIUM" | "HARD";
  /** Bloom's cognitive level — drives the difficulty ladder in generation. */
  cognitiveLevel: "RECALL" | "UNDERSTAND" | "APPLY" | "ANALYZE" | "EVALUATE";
  /** Optional known misconception to test against. */
  commonMisconception?: string;
}

export interface ExtractionResult {
  units: AssessableUnit[];
  /** How many chunks were actually consulted. */
  chunkCount: number;
  /** True when we had to fall back to the heuristic extractor because the
   *  LLM call failed or returned no units. */
  usedFallback: boolean;
  /** Reason string if the fallback fired. */
  fallbackReason?: string;
}

// Tight budgets — the extractor only needs enough chunks to see the course's
// main ideas once. A 20k-word slide deck compresses cleanly into ~8 top
// chunks (~6k chars). Bigger prompts just slow gpt-4o-mini down without
// improving unit quality.
const MAX_CHUNKS_PER_PASS = 10;
const MAX_CONTEXT_CHARS = 12_000;

// ── Public API ─────────────────────────────────────────────────────────────

/**
 * Given the filtered chunks, extract the assessable units the generator
 * should turn into questions. Uses the LLM when a provider is configured;
 * falls back to a deterministic heuristic when it isn't.
 */
export async function extractAssessableUnits(
  scored: ScoredChunk[],
  options: {
    targetCount: number;
    topicHints?: string[];
    conceptHints?: string[];
    materialTitles?: string[];
    /** Override the provider used for extraction. When undefined, the
     *  provider is chosen via the ASSESSMENT_UNIT_EXTRACTION_MODEL env flag:
     *    "cheap"      → getCheapAIProvider (gpt-4.1-mini / haiku / flash)
     *    "generation" → getGenerationAIProvider (gpt-4.1 / sonnet / gemini-pro)
     *    unset/other  → getAIProvider (current default, gpt-4o-mini etc.)
     *  Extraction is structured information extraction, not creative
     *  generation, so "cheap" is the recommended setting once validated. */
    provider?: AIProvider;
  }
): Promise<ExtractionResult> {
  if (scored.length === 0) {
    return { units: [], chunkCount: 0, usedFallback: false };
  }

  // Take the highest-quality chunks so the extractor isn't wading through
  // noise. We intentionally keep the *top* chunks, not a random sample.
  const topChunks = scored
    .slice()
    .sort((a, b) => b.quality.score - a.quality.score)
    .slice(0, MAX_CHUNKS_PER_PASS);

  // Build a compact, numbered context.
  const context = buildCompactContext(topChunks.map((s) => s.chunk));

  // Ask for a modest over-extraction (1.4×) so we still have buffer after
  // validation. Previously we asked for 2× which blew past the max_tokens
  // budget and truncated the JSON mid-string.
  const askedFor = Math.max(Math.ceil(options.targetCount * 1.4), 6);

  const ai = options.provider ?? selectExtractionProvider();
  let llmContent: string | null = null;
  try {
    // ~180 tokens per unit body (title + fact + misconception + metadata)
    // + 300 tokens of scaffolding. Cap at 5500 so even a 25-unit pass
    // can't truncate.
    const extractorBudget = Math.max(1500, askedFor * 180 + 300);
    llmContent = await ai.generateText({
      messages: [
        { role: "system", content: EXTRACTION_SYSTEM_PROMPT },
        {
          role: "user",
          content: buildExtractionUserPrompt({
            context,
            askedFor,
            topicHints: options.topicHints ?? [],
            conceptHints: options.conceptHints ?? [],
            materialTitles: options.materialTitles ?? [],
          }),
        },
      ],
      maxTokens: Math.min(extractorBudget, 5500),
      temperature: 0.2,
      json: true,
    });
  } catch (err) {
    logger.warn("Assessable-unit extraction LLM call threw", {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  if (llmContent) {
    try {
      const parsed = JSON.parse(llmContent) as { units?: RawUnit[] };
      const rawUnits = Array.isArray(parsed.units) ? parsed.units : [];
      const units = normaliseUnits(rawUnits, topChunks);
      if (units.length > 0) {
        return {
          units,
          chunkCount: topChunks.length,
          usedFallback: false,
        };
      }
      logger.warn("Assessable-unit extractor returned 0 usable units", {
        rawCount: rawUnits.length,
      });
    } catch (err) {
      logger.warn("Failed to parse assessable-unit JSON", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Deterministic fallback — scans for definitional sentences and procedural
  // step markers. Lower yield than the LLM version but never produces the
  // "explain this section" garbage.
  return {
    units: heuristicExtract(topChunks, options.targetCount),
    chunkCount: topChunks.length,
    usedFallback: true,
    fallbackReason: llmContent
      ? "llm_returned_no_units"
      : "llm_unavailable_or_failed",
  };
}

/** Choose the provider for unit extraction based on env flag.
 *  Unit extraction is structured information extraction (not creative
 *  generation) — cheap models (gpt-4.1-mini, haiku) handle it well and run
 *  ~5× cheaper. Default is the existing getAIProvider() for backward
 *  compatibility; flip ASSESSMENT_UNIT_EXTRACTION_MODEL=cheap after
 *  validating that the planner accepts the full unit count. */
function selectExtractionProvider(): AIProvider {
  const flag = (process.env.ASSESSMENT_UNIT_EXTRACTION_MODEL ?? "").toLowerCase();
  if (flag === "cheap") return getCheapAIProvider().provider;
  if (flag === "generation") return getGenerationAIProvider().provider;
  return getAIProvider();
}

// ── Prompt ─────────────────────────────────────────────────────────────────

const EXTRACTION_SYSTEM_PROMPT = `You are MasterAlp, an academic content analyst. Your job is to read course material and identify specific ASSESSABLE UNITS — concrete facts a student could be tested on.

You are NOT writing questions. You are listing the raw knowledge units that a later stage will turn into questions.

RULES:
1. Each unit must be concrete, specific, and self-contained. Announcements, slide titles, course logistics, bibliographies, and table-of-contents entries are NOT assessable. Skip them.
2. A unit must be about something the student should know or be able to do — a definition, a procedure, a formula, a cause/effect claim, a distinction between two things, or a worked example.
3. Do NOT emit vague units like "the concepts in this section". Name the concept.
4. Do NOT invent facts that aren't in the source text.
5. If a chunk is pure heading/title with no explanation, do not extract a unit from it.
6. Prefer units you could write a one-sentence test question about.
7. For each unit, include:
   - "type": one of DEFINITION, PROCEDURE, FORMULA, CLAIM, MECHANISM, CONTRAST, EXAMPLE
   - "title": the short name of the thing being tested (e.g. "Program counter", "Stack push in MIPS", "Law of demand")
   - "fact": a 1-3 sentence, self-contained factual statement the question will be built from. This must be understandable without looking at the original chunk.
   - "topic": the broader topic this belongs to if obvious
   - "concept": the specific concept name if obvious
   - "questionShape": a short hint like "What does X store?", "Name the step after Y", "How does A differ from B?", "Why does Z happen?"
   - "suggestedDifficulty": EASY / MEDIUM / HARD
   - "cognitiveLevel": Bloom's taxonomy level. MUST match difficulty:
     EASY → RECALL (remember a fact) or UNDERSTAND (explain in own words)
     MEDIUM → APPLY (use in a scenario) or ANALYZE (compare, decompose)
     HARD → EVALUATE (judge, justify, multi-step reasoning, transfer to novel scenario)
   - "commonMisconception": a typical wrong answer a student might give. REQUIRED for DEFINITION and PROCEDURE types. Should be a specific, plausible wrong answer, not a vague description. Examples: "confuses stack pointer with program counter", "applies the formula to the wrong variable", "reverses the order of steps 2 and 3".
   - "sourceChunks": array of chunk ids this unit came from (use the [CHUNK id=xxx] markers in the source)
   - "worthiness": 0-1 score of how strong this unit is as assessment material. Reject anything below 0.4 by not emitting it.

Return valid JSON:
{
  "units": [
    {
      "type": "DEFINITION",
      "title": "string",
      "fact": "string",
      "topic": "string or null",
      "concept": "string or null",
      "questionShape": "string",
      "suggestedDifficulty": "EASY" | "MEDIUM" | "HARD",
      "cognitiveLevel": "RECALL" | "UNDERSTAND" | "APPLY" | "ANALYZE" | "EVALUATE",
      "commonMisconception": "string or null",
      "sourceChunks": ["chunkId1"],
      "worthiness": 0.85
    }
  ]
}`;

interface ExtractionPromptArgs {
  context: string;
  askedFor: number;
  topicHints: string[];
  conceptHints: string[];
  materialTitles: string[];
}

function buildExtractionUserPrompt(args: ExtractionPromptArgs): string {
  const topicLine =
    args.topicHints.length > 0
      ? `\nProfessor-emphasised topics (prefer units from these): ${args.topicHints.join(", ")}`
      : "";
  const conceptLine =
    args.conceptHints.length > 0
      ? `\nCourse concepts referenced: ${args.conceptHints.slice(0, 10).join(", ")}`
      : "";
  const matLine =
    args.materialTitles.length > 0
      ? `\nMaterials in scope: ${args.materialTitles.join(", ")}`
      : "";

  return `Extract ~${args.askedFor} high-quality assessable units from the source below.${topicLine}${conceptLine}${matLine}

SOURCE (each block starts with a [CHUNK id=...] marker):
${args.context}

Remember: reject announcements, slide titles with no body, logistics, and vague prose. If a chunk has nothing concrete to teach, skip it.`;
}

// ── Context builder ────────────────────────────────────────────────────────

function buildCompactContext(chunks: RetrievedChunk[]): string {
  const parts: string[] = [];
  let budget = MAX_CONTEXT_CHARS;
  for (const c of chunks) {
    const header = `\n[CHUNK id=${c.id}${c.sectionTitle ? ` section="${c.sectionTitle}"` : ""}${
      c.pageNumber ? ` page=${c.pageNumber}` : ""
    }]`;
    const body = c.text.trim();
    const block = `${header}\n${body}\n`;
    if (block.length > budget) {
      // Truncate this last chunk to fit, then stop.
      parts.push(block.slice(0, Math.max(0, budget)));
      break;
    }
    parts.push(block);
    budget -= block.length;
  }
  return parts.join("");
}

// ── Normalisation ──────────────────────────────────────────────────────────

interface RawUnit {
  type?: string;
  title?: string;
  fact?: string;
  topic?: string | null;
  concept?: string | null;
  questionShape?: string;
  suggestedDifficulty?: string;
  cognitiveLevel?: string;
  commonMisconception?: string | null;
  sourceChunks?: unknown;
  worthiness?: number;
}

const VALID_TYPES: AssessableUnitType[] = [
  "DEFINITION",
  "PROCEDURE",
  "FORMULA",
  "CLAIM",
  "MECHANISM",
  "CONTRAST",
  "EXAMPLE",
];

const VALID_DIFFICULTIES = new Set(["EASY", "MEDIUM", "HARD"]);
const VALID_COG = new Set(["RECALL", "UNDERSTAND", "APPLY", "ANALYZE", "EVALUATE",
  // Accept old-format values from cached data / older model outputs:
  "UNDERSTANDING", "APPLICATION", "ANALYSIS"]);

// Normalize old cognitive level names to the new Bloom's set.
const COG_NORMALIZE: Record<string, string> = {
  UNDERSTANDING: "UNDERSTAND",
  APPLICATION: "APPLY",
  ANALYSIS: "ANALYZE",
};

function normaliseUnits(raw: RawUnit[], chunks: ScoredChunk[]): AssessableUnit[] {
  const validIds = new Set(chunks.map((c) => c.chunk.id));
  const out: AssessableUnit[] = [];
  let idx = 0;

  for (const r of raw) {
    if (!r || typeof r !== "object") continue;

    const type = (r.type ?? "").toUpperCase();
    if (!VALID_TYPES.includes(type as AssessableUnitType)) continue;

    const title = typeof r.title === "string" ? r.title.trim() : "";
    const fact = typeof r.fact === "string" ? r.fact.trim() : "";
    if (title.length < 2 || fact.length < 20) continue;

    // Reject units that are just the section title restated
    if (title.toLowerCase() === fact.toLowerCase()) continue;

    // Filter the source chunks down to ones we actually sent.
    const sourceChunkIds: string[] = [];
    if (Array.isArray(r.sourceChunks)) {
      for (const cid of r.sourceChunks) {
        if (typeof cid === "string" && validIds.has(cid)) {
          sourceChunkIds.push(cid);
        }
      }
    }
    if (sourceChunkIds.length === 0) {
      // Fall back to the top-scored chunk so the question still has grounding.
      sourceChunkIds.push(chunks[0]?.chunk.id ?? "");
    }

    const worthiness =
      typeof r.worthiness === "number"
        ? Math.max(0, Math.min(1, r.worthiness))
        : 0.6;
    if (worthiness < 0.4) continue;

    out.push({
      id: `u${idx++}`,
      type: type as AssessableUnitType,
      title,
      fact,
      topic: typeof r.topic === "string" ? r.topic : undefined,
      concept: typeof r.concept === "string" ? r.concept : undefined,
      questionShape:
        typeof r.questionShape === "string" && r.questionShape.trim().length > 0
          ? r.questionShape.trim()
          : defaultQuestionShape(type as AssessableUnitType, title),
      suggestedDifficulty: (VALID_DIFFICULTIES.has((r.suggestedDifficulty ?? "").toUpperCase())
        ? (r.suggestedDifficulty ?? "MEDIUM").toUpperCase()
        : "MEDIUM") as "EASY" | "MEDIUM" | "HARD",
      cognitiveLevel: (() => {
        const raw = (r.cognitiveLevel ?? "").toUpperCase();
        if (!VALID_COG.has(raw)) return "UNDERSTAND" as const;
        const normalized = COG_NORMALIZE[raw] ?? raw;
        return normalized as AssessableUnit["cognitiveLevel"];
      })(),
      commonMisconception:
        typeof r.commonMisconception === "string" && r.commonMisconception.trim()
          ? r.commonMisconception.trim()
          : undefined,
      sourceChunkIds,
      worthiness,
    });
  }

  // Deduplicate by title
  const seen = new Set<string>();
  return out.filter((u) => {
    const key = u.title.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function defaultQuestionShape(type: AssessableUnitType, title: string): string {
  switch (type) {
    case "DEFINITION":
      return `What is ${title}?`;
    case "PROCEDURE":
      return `Describe the correct sequence of steps for ${title}.`;
    case "FORMULA":
      return `What do the variables in the formula for ${title} represent?`;
    case "CLAIM":
      return `Justify the claim about ${title}.`;
    case "MECHANISM":
      return `Explain how ${title} works.`;
    case "CONTRAST":
      return `How does ${title} differ from related concepts?`;
    case "EXAMPLE":
      return `Work through the example of ${title}.`;
  }
}

// ── Heuristic fallback extractor ───────────────────────────────────────────
//
//  This is what runs when no AI provider is configured or the call fails.
//  It's intentionally conservative — we'd rather emit FEW solid units than
//  many junk ones. The old fallback's sin was "emit N=questionCount junk
//  items no matter what"; this one emits only what it can justify.

function heuristicExtract(
  chunks: ScoredChunk[],
  targetCount: number
): AssessableUnit[] {
  const out: AssessableUnit[] = [];
  const seenTitles = new Set<string>();
  let idx = 0;

  // Only accept titles that look like real concept names: a short
  // capitalised noun-phrase of 1–5 tokens, no stopword starters, no
  // sentence fragments. The old regex was catching things like
  // "Most programs consist of several files" or "When a function".
  const DEFINITION_RE =
    /\b([A-Z][A-Za-z0-9()-]*(?:\s+[A-Za-z0-9()-]+){0,4})\s+(?:is|are)\s+(?:a|an|the)\s+([^.]{40,260})\./g;
  const BAD_TITLE_STARTS = new Set([
    "the", "a", "an", "this", "that", "these", "those",
    "when", "where", "while", "after", "before", "during",
    "most", "some", "many", "few", "all", "each", "every",
    "there", "here", "it", "they", "we", "you", "its",
    "if", "unless", "since", "because",
  ]);

  for (const s of chunks) {
    if (out.length >= targetCount * 2) break;
    const text = s.chunk.text;
    DEFINITION_RE.lastIndex = 0;
    let match;
    while ((match = DEFINITION_RE.exec(text)) !== null) {
      if (out.length >= targetCount * 2) break;

      const rawTitle = match[1].trim();
      const article = match[0].match(/\b(is|are)\s+(a|an|the)/)?.[0] ?? "is a";
      const body = match[2].trim();

      // Reject bad titles: starts with stopword, too long, or looks like
      // a sentence fragment.
      const titleTokens = rawTitle.split(/\s+/);
      const firstTokenLower = titleTokens[0].toLowerCase();
      if (BAD_TITLE_STARTS.has(firstTokenLower)) continue;
      if (titleTokens.length > 5) continue;
      if (rawTitle.length < 3) continue;

      const key = rawTitle.toLowerCase();
      if (seenTitles.has(key)) continue;
      seenTitles.add(key);

      // Build a fact body and a specific question shape that references
      // enough context to pass the "short prompt" validator ("What is X?"
      // alone is rejected by the validator if X is a single short term,
      // so we anchor it in the material title).
      const fact = `${rawTitle} ${article} ${body}`;
      const materialContext = s.chunk.materialTitle
        ? ` as described in "${s.chunk.materialTitle}"`
        : "";
      const questionShape = `What is ${rawTitle}${materialContext}, and what role does it play in the course material?`;

      out.push({
        id: `hu${idx++}`,
        type: "DEFINITION",
        title: rawTitle,
        fact,
        topic: s.chunk.sectionTitle ?? undefined,
        questionShape,
        sourceChunkIds: [s.chunk.id],
        worthiness: 0.55,
        suggestedDifficulty: "EASY",
        cognitiveLevel: "UNDERSTAND",
      });
    }
  }

  return out;
}
