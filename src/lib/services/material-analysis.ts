import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider, getActiveConfig } from "@/lib/ai/provider";
import { wrapMaterialChunk, MATERIAL_CHUNK_RULE } from "@/lib/ai/sanitize";
import type { MaterialChunk } from "@/generated/prisma/client";

const MODEL_LABEL_FALLBACK = "masteralp-analyzer";
const ANALYSIS_VERSION = 3;

// ── Types ──

export interface MaterialAnalysisResult {
  shortSummary: string;
  detailedSummary: string;
  keyTakeaways: string[];
  topics: ExtractedTopic[];
  concepts: ExtractedConcept[];
  factsAndFormulas: string[];
  likelyTestablePoints: string[];
  studyPriority: "HIGH" | "MEDIUM" | "LOW";
  difficultyLevel: "INTRODUCTORY" | "INTERMEDIATE" | "ADVANCED" | "MIXED";
  confidenceScore: number;
  completenessScore: number;
  completenessWarnings: string[];
  contentCategory: string;
  contentTags: string[];
  learningObjectives: string[];
  recommendedUses: string[];
  prerequisiteTopics: string[];
  assessmentRelevance: AssessmentRelevance;
  estimatedStudyMins: number;
  moduleDetected: string | null;
  chapterDetected: string | null;
  keyQuestions: string[];
  materialType: string;
}

interface AssessmentRelevance {
  examLikelihood: "HIGH" | "MEDIUM" | "LOW";
  questionTypes: string[];
  testableDepth: string;
}

interface ExtractedTopic {
  name: string;
  description: string;
  parentTopic: string | null;
  importance: "HIGH" | "MEDIUM" | "LOW";
  isInferred: boolean;
  subtopics: string[];
}

interface ExtractedConcept {
  name: string;
  definition: string;
  category: string;
  relatedTopics: string[];
  isInferred: boolean;
}

// ── Main Pipeline ──

export async function analyzeMaterial(materialId: string): Promise<void> {
  const material = await db.material.findUnique({
    where: { id: materialId },
    include: {
      chunks: { orderBy: { chunkIndex: "asc" } },
    },
  });

  if (!material || material.processingStatus !== "READY") {
    throw new Error("Material must be in READY state before analysis");
  }

  await db.material.update({
    where: { id: materialId },
    data: { analysisStatus: "ANALYZING" },
  });

  try {
    const analysis = await runAnalysis(material.title, material.chunks);

    // Resolve chunk-level provenance for every extracted topic and concept.
    // The AI returns names only; we map those names back to the actual
    // chunks they appear in so downstream retrieval can jump straight to
    // the right section without re-scanning the text.
    const topicAnchors = buildTopicChunkAnchors(
      analysis.topics,
      material.chunks
    );
    const conceptAnchors = buildConceptChunkAnchors(
      analysis.concepts,
      material.chunks
    );

    // Classify every chunk's "shape" so retrieval and generation can prefer
    // definitions for concept checks, examples for application questions,
    // exercises for drill practice, etc.
    const chunkLabels = classifyChunkShapes(material.chunks);

    await db.$transaction(async (tx) => {
      await tx.materialInsight.deleteMany({ where: { materialId } });
      await tx.materialTopicEntry.deleteMany({ where: { materialId } });
      await tx.materialConceptEntry.deleteMany({ where: { materialId } });

      await tx.materialInsight.create({
        data: {
          materialId,
          shortSummary: analysis.shortSummary,
          detailedSummary: analysis.detailedSummary,
          keyTakeaways: analysis.keyTakeaways as unknown as object,
          topicsJson: JSON.parse(JSON.stringify(analysis.topics)),
          conceptsJson: JSON.parse(JSON.stringify(analysis.concepts)),
          factsAndFormulas: analysis.factsAndFormulas as unknown as object,
          likelyTestablePoints: analysis.likelyTestablePoints as unknown as object,
          studyPriority: analysis.studyPriority,
          difficultyLevel: analysis.difficultyLevel,
          confidenceScore: analysis.confidenceScore,
          completenessScore: analysis.completenessScore,
          completenessWarnings: analysis.completenessWarnings as unknown as object,
          contentCategory: analysis.contentCategory || null,
          contentTags: analysis.contentTags as unknown as object,
          learningObjectives: analysis.learningObjectives as unknown as object,
          recommendedUses: analysis.recommendedUses as unknown as object,
          prerequisiteTopics: analysis.prerequisiteTopics as unknown as object,
          assessmentRelevance: JSON.parse(JSON.stringify(analysis.assessmentRelevance)),
          estimatedStudyMins: analysis.estimatedStudyMins,
          moduleDetected: analysis.moduleDetected,
          chapterDetected: analysis.chapterDetected,
          keyQuestions: analysis.keyQuestions as unknown as object,
          modelUsed: resolveActiveModelLabel(),
          version: ANALYSIS_VERSION,
        },
      });

      let topicIdx = 0;
      for (const topic of analysis.topics) {
        const anchors = topicAnchors.get(topic.name.toLowerCase()) ?? [];
        await tx.materialTopicEntry.create({
          data: {
            materialId,
            name: topic.name,
            description: topic.description,
            parentTopic: topic.parentTopic,
            importance: topic.importance,
            isInferred: topic.isInferred,
            // FIX: previously this column was populated with subtopic *names*.
            // We now store a structured list of `{ id, section }` anchors
            // pointing at the actual chunks the topic is grounded in, so
            // retrieval can jump straight to the right section.
            sourceChunks: anchors as unknown as object,
            sortOrder: topicIdx++,
          },
        });
      }

      for (const concept of analysis.concepts) {
        const anchors = conceptAnchors.get(concept.name.toLowerCase()) ?? [];
        await tx.materialConceptEntry.create({
          data: {
            materialId,
            name: concept.name,
            definition: concept.definition,
            category: concept.category,
            relatedTopics: concept.relatedTopics,
            isInferred: concept.isInferred,
            sourceChunks: anchors as unknown as object,
          },
        });
      }

      // Persist per-chunk shape labels so retrieval can prefer the right
      // kind of chunk for the task at hand (definition / example / formula /
      // exercise / general).
      for (const [chunkId, label] of chunkLabels) {
        if (!label) continue;
        await tx.materialChunk.update({
          where: { id: chunkId },
          data: { semanticLabel: label },
        });
      }

      const difficultyMap: Record<string, "INTRODUCTORY" | "INTERMEDIATE" | "ADVANCED" | "MIXED"> = {
        INTRODUCTORY: "INTRODUCTORY",
        INTERMEDIATE: "INTERMEDIATE",
        ADVANCED: "ADVANCED",
        MIXED: "MIXED",
      };

      await tx.material.update({
        where: { id: materialId },
        data: {
          analysisStatus: "COMPLETED",
          analysisVersion: ANALYSIS_VERSION,
          tags: analysis.contentTags as unknown as object,
          topicsCovered: analysis.topics.map((t) => t.name) as unknown as object,
          description: analysis.shortSummary,
          materialType: inferMaterialType(analysis.materialType, material.originalFileName),
          difficulty: difficultyMap[analysis.difficultyLevel] ?? null,
          estimatedStudyMins: analysis.estimatedStudyMins,
          qualityScore: analysis.confidenceScore * analysis.completenessScore,
          recommendedUses: analysis.recommendedUses as unknown as object,
          learningObjectives: analysis.learningObjectives as unknown as object,
          prerequisiteTopics: analysis.prerequisiteTopics as unknown as object,
          assessmentRelevance: JSON.parse(JSON.stringify(analysis.assessmentRelevance)),
          moduleOrUnit: analysis.moduleDetected,
          chapterRef: analysis.chapterDetected,
        },
      });
    });

    await Promise.allSettled([
      autoOrganizeMaterial(materialId, material.userId, analysis),
      linkToCourseTaxonomy(materialId, material.courseId),
      detectRelatedMaterials(materialId, material.userId, material.courseId),
    ]);
  } catch (err) {
    logger.error("Material analysis failed", { materialId, error: err instanceof Error ? err.message : String(err) });
    await db.material.update({
      where: { id: materialId },
      data: { analysisStatus: "FAILED" },
    });
    throw err;
  }
}

// ── AI Analysis ──

function resolveActiveModelLabel(): string {
  const cfg = getActiveConfig();
  if (cfg) return `${cfg.provider}:${cfg.model}`;
  const envProvider = process.env.AI_PROVIDER;
  const envModel = process.env.AI_MODEL;
  if (envProvider && envModel) return `${envProvider}:${envModel}`;
  if (envProvider) return envProvider;
  return MODEL_LABEL_FALLBACK;
}

async function runAnalysis(
  title: string,
  chunks: Pick<MaterialChunk, "id" | "text" | "sectionTitle" | "chunkIndex" | "pageNumber" | "tokenCount">[]
): Promise<MaterialAnalysisResult> {
  // Route through the unified AI provider so configured Gemini / Claude /
  // OpenAI deployments all work. Previously this function ignored the
  // provider abstraction and called OpenAI directly, which silently fell
  // back to a useless template-only analysis on Gemini/Anthropic installs.
  const ai = getAIProvider();

  // Build the context ourselves here so we can embed section titles and
  // page numbers without relying on retrieval's `{{CHUNK:id}}` markers
  // (we want plain text for the analyzer to reason over cleanly).
  const contextParts: string[] = [];
  let ctxTokens = 0;
  const MAX_CONTEXT_TOKENS = 14000;
  for (const c of chunks) {
    const header = c.sectionTitle
      ? `\n[Section: ${c.sectionTitle}${c.pageNumber ? ` — page ${c.pageNumber}` : ""}]`
      : c.pageNumber
        ? `\n[Page ${c.pageNumber}]`
        : "";
    // 2026-05 audit P1-3: wrap user-uploaded material in a tagged
    // block and strip prompt-injection patterns so a malicious PDF
    // can't issue instructions to the analyser.
    const entry = `${header}\n${wrapMaterialChunk(c.text)}\n`;
    const entryTokens = Math.ceil(entry.length / 4);
    if (ctxTokens + entryTokens > MAX_CONTEXT_TOKENS) break;
    contextParts.push(entry);
    ctxTokens += entryTokens;
  }
  const sourceContext = contextParts.join("\n");

  const systemPrompt = `You are MasterAlp, an expert academic material analyst. Analyze uploaded course materials and produce structured academic intelligence for an intelligent learning platform.

UNTRUSTED INPUT: ${MATERIAL_CHUNK_RULE}

RULES:
1. Extract ONLY what is supported by the source text. Mark inferred items with "isInferred": true.
2. Never fabricate facts, definitions, or formulas not present in the source.
3. Assign honest confidence and completeness scores.
4. Flag partial or cut-off materials in completenessWarnings.
5. Identify likely exam content based on emphasis, repetition, and complexity.
6. Categorize difficulty by cognitive level (recall vs application vs analysis).
7. Determine a broad academic subject (2-4 words, e.g. "Linear Algebra").
8. Generate 3-8 content tags (1-3 words each).
9. Identify learning objectives — what should a student be able to do after studying this.
10. Determine recommended uses: when would this material be most useful.
11. Identify prerequisite knowledge needed to understand this material.
12. Assess how relevant this is for exams and what types of questions it supports.
13. Estimate realistic study time in minutes.
14. Detect if this belongs to a specific module/unit or chapter.
15. Generate key questions a student should be able to answer after studying this.
16. Infer the material type (TEXTBOOK, SLIDES, NOTES, ARTICLE, PRACTICE_SET, VIDEO, OTHER).

Return valid JSON matching this schema:
{
  "shortSummary": "1-2 sentence summary",
  "detailedSummary": "3-5 paragraph thorough summary",
  "keyTakeaways": ["5-15 most important points"],
  "topics": [{
    "name": "topic name",
    "description": "what this topic covers",
    "parentTopic": "parent topic name or null",
    "importance": "HIGH" | "MEDIUM" | "LOW",
    "isInferred": false,
    "subtopics": ["subtopic names"]
  }],
  "concepts": [{
    "name": "concept/term name",
    "definition": "definition from the material",
    "category": "definition" | "formula" | "fact" | "principle" | "vocabulary" | "framework" | "process" | "other",
    "relatedTopics": ["related topic names"],
    "isInferred": false
  }],
  "factsAndFormulas": ["important facts, formulas, rules"],
  "likelyTestablePoints": ["content likely on exams, with rationale"],
  "studyPriority": "HIGH" | "MEDIUM" | "LOW",
  "difficultyLevel": "INTRODUCTORY" | "INTERMEDIATE" | "ADVANCED" | "MIXED",
  "confidenceScore": 0.0-1.0,
  "completenessScore": 0.0-1.0,
  "completenessWarnings": ["warnings about gaps"],
  "contentCategory": "broad academic subject (2-4 words)",
  "contentTags": ["tag1", "tag2"],
  "learningObjectives": ["After studying this, a student should be able to..."],
  "recommendedUses": ["PRE_EXAM_REVIEW", "REMEDIATION", "LECTURE_COMPANION", "DEEP_DIVE", "QUICK_REFERENCE", "PRACTICE", "FOUNDATIONAL", "SUPPLEMENTARY"],
  "prerequisiteTopics": ["topics student should know first"],
  "assessmentRelevance": {
    "examLikelihood": "HIGH" | "MEDIUM" | "LOW",
    "questionTypes": ["MULTIPLE_CHOICE", "SHORT_ANSWER", "LONG_ANSWER", etc.],
    "testableDepth": "brief description of what could be tested"
  },
  "estimatedStudyMins": 30,
  "moduleDetected": "Module 3: Thermodynamics" or null,
  "chapterDetected": "Chapter 5" or null,
  "keyQuestions": ["Questions a student should answer after studying this"],
  "materialType": "TEXTBOOK" | "SLIDES" | "NOTES" | "ARTICLE" | "PRACTICE_SET" | "VIDEO" | "OTHER"
}`;

  const userPrompt = `Analyze this academic material titled "${title}" and produce structured intelligence.\n\nSOURCE MATERIAL:\n${sourceContext}`;

  try {
    const content = await ai.generateText({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      maxTokens: 6000,
      temperature: 0.3,
      json: true,
    });

    if (!content) {
      logger.warn("Material analysis AI call returned empty — using fallback", {
        component: "material-analysis",
      });
      return buildFallbackAnalysis(title, chunks);
    }

    const parsed = JSON.parse(content) as MaterialAnalysisResult;

    parsed.confidenceScore = clamp(parsed.confidenceScore ?? 0.5, 0, 1);
    parsed.completenessScore = clamp(parsed.completenessScore ?? 0.5, 0, 1);
    parsed.keyTakeaways = parsed.keyTakeaways ?? [];
    parsed.topics = parsed.topics ?? [];
    parsed.concepts = parsed.concepts ?? [];
    parsed.factsAndFormulas = parsed.factsAndFormulas ?? [];
    parsed.likelyTestablePoints = parsed.likelyTestablePoints ?? [];
    parsed.completenessWarnings = parsed.completenessWarnings ?? [];
    parsed.contentCategory = parsed.contentCategory ?? inferCategoryFromTitle(title);
    parsed.contentTags = parsed.contentTags ?? [];
    parsed.learningObjectives = parsed.learningObjectives ?? [];
    parsed.recommendedUses = parsed.recommendedUses ?? [];
    parsed.prerequisiteTopics = parsed.prerequisiteTopics ?? [];
    parsed.assessmentRelevance = parsed.assessmentRelevance ?? { examLikelihood: "MEDIUM", questionTypes: [], testableDepth: "" };
    parsed.estimatedStudyMins = parsed.estimatedStudyMins ?? estimateStudyTime(chunks);
    parsed.moduleDetected = parsed.moduleDetected ?? null;
    parsed.chapterDetected = parsed.chapterDetected ?? null;
    parsed.keyQuestions = parsed.keyQuestions ?? [];
    parsed.materialType = parsed.materialType ?? "OTHER";

    return parsed;
  } catch (err) {
    logger.error("AI analysis failed", { component: "material-analysis", error: err instanceof Error ? err.message : String(err) });
    return buildFallbackAnalysis(title, chunks);
  }
}

// ── Chunk-level provenance + shape classification ─────────────────────────

type ChunkLike = Pick<
  MaterialChunk,
  "id" | "text" | "sectionTitle" | "chunkIndex" | "pageNumber"
>;

interface ChunkAnchorRecord {
  id: string;
  section: string | null;
  page: number | null;
  idx: number;
}

/**
 * Given the AI's extracted topics and the actual chunks the file was split
 * into, return a Map<topicNameLower, ChunkAnchorRecord[]> identifying the
 * chunk IDs that ground each topic. This is the key piece that makes
 * retrieval v2 and the material grounding service actually work — without
 * it, every "sourceChunks" list is empty and retrieval has to fall back to
 * raw text matching.
 *
 * Algorithm:
 *   1. If the topic name appears verbatim in a chunk's text or section
 *      heading, claim it.
 *   2. If any token of the topic name (length > 3) appears in the chunk's
 *      section heading, claim it as a weaker match.
 *   3. Otherwise fall back to a keyword-count match across all tokens.
 * We keep at most 6 anchors per topic, the first being the strongest.
 */
function buildTopicChunkAnchors(
  topics: ExtractedTopic[],
  chunks: ChunkLike[]
): Map<string, ChunkAnchorRecord[]> {
  const out = new Map<string, ChunkAnchorRecord[]>();
  for (const topic of topics) {
    const needle = topic.name.trim().toLowerCase();
    if (!needle) continue;
    const tokens = needle
      .split(/\s+/)
      .filter((t) => t.length > 3 && !STOPWORDS.has(t));

    const scored: { chunk: ChunkLike; score: number }[] = [];
    for (const c of chunks) {
      const text = c.text.toLowerCase();
      const section = (c.sectionTitle ?? "").toLowerCase();
      let score = 0;
      if (text.includes(needle)) score += 10;
      if (section.includes(needle)) score += 15;
      if (score === 0 && tokens.length > 0) {
        let hits = 0;
        for (const t of tokens) {
          if (text.includes(t)) hits++;
          if (section.includes(t)) hits += 2;
        }
        if (hits > 0) score = Math.min(hits, 8);
      }
      if (score > 0) scored.push({ chunk: c, score });
    }

    scored.sort((a, b) => b.score - a.score);
    const anchors: ChunkAnchorRecord[] = scored.slice(0, 6).map((s) => ({
      id: s.chunk.id,
      section: s.chunk.sectionTitle,
      page: s.chunk.pageNumber,
      idx: s.chunk.chunkIndex,
    }));
    out.set(needle, anchors);
  }
  return out;
}

/** Same idea for concepts. Concepts tend to be shorter names so we also
 *  accept a match if the definition text appears in the chunk. */
function buildConceptChunkAnchors(
  concepts: ExtractedConcept[],
  chunks: ChunkLike[]
): Map<string, ChunkAnchorRecord[]> {
  const out = new Map<string, ChunkAnchorRecord[]>();
  for (const concept of concepts) {
    const needle = concept.name.trim().toLowerCase();
    if (!needle) continue;
    const defFragment =
      (concept.definition ?? "").trim().toLowerCase().slice(0, 60) || null;

    const scored: { chunk: ChunkLike; score: number }[] = [];
    for (const c of chunks) {
      const text = c.text.toLowerCase();
      const section = (c.sectionTitle ?? "").toLowerCase();
      let score = 0;
      if (text.includes(needle)) score += 10;
      if (section.includes(needle)) score += 12;
      if (defFragment && text.includes(defFragment)) score += 4;
      if (score > 0) scored.push({ chunk: c, score });
    }

    scored.sort((a, b) => b.score - a.score);
    out.set(
      needle,
      scored.slice(0, 4).map((s) => ({
        id: s.chunk.id,
        section: s.chunk.sectionTitle,
        page: s.chunk.pageNumber,
        idx: s.chunk.chunkIndex,
      }))
    );
  }
  return out;
}

/**
 * Classify each chunk by shape so retrieval can prefer "definition" chunks
 * for concept checks, "example" chunks for applied practice, "formula"
 * chunks for computation questions, and so on. Cheap and deterministic.
 */
function classifyChunkShapes(chunks: ChunkLike[]): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const c of chunks) {
    const text = c.text;
    const lower = text.toLowerCase();
    const labels: string[] = [];

    // Formulas: lots of math symbols or equals signs per line
    const mathDensity =
      (lower.match(/[=+\-/*^∑∫√≈≤≥≠]/g) || []).length / Math.max(text.length, 1);
    if (mathDensity > 0.01) labels.push("formula");

    // Definitions: "X is a...", "X refers to...", "defined as"
    if (
      /\b(is|are)\s+(a|an|the)\s+[a-z]/i.test(text) ||
      /\bdefined as\b/i.test(text) ||
      /\brefers to\b/i.test(text) ||
      /:\s*[A-Z]/.test(text.slice(0, 200))
    ) {
      labels.push("definition");
    }

    // Examples / worked problems
    if (
      /\b(for example|e\.g\.|such as|consider|suppose|imagine|worked example)\b/i.test(
        text
      ) ||
      /\bstep\s*\d/i.test(text)
    ) {
      labels.push("example");
    }

    // Exercises / practice sets
    if (
      /\bexercise\b/i.test(text) ||
      /\bpractice\b/i.test(text) ||
      /\bproblem\s*\d/i.test(text) ||
      /^\s*\d+\.\s+/m.test(text)
    ) {
      labels.push("exercise");
    }

    // Narrative / prose (default fallback)
    if (labels.length === 0) labels.push("general");

    out.set(c.id, labels.slice(0, 3).join(","));
  }
  return out;
}

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "into",
  "from",
  "this",
  "that",
  "these",
  "those",
  "which",
  "what",
  "when",
  "where",
  "about",
  "over",
  "some",
  "many",
  "most",
  "such",
  "their",
  "there",
  "between",
  "under",
  "above",
  "into",
]);

// ── Course Taxonomy Linking ──

/**
 * Link extracted MaterialTopicEntry / MaterialConceptEntry rows to the
 * course knowledge graph (Topic / Concept tables). Records the *provenance*
 * of each link (EXACT vs FUZZY vs UNLINKED) and a confidence score so the
 * UI can surface low-confidence matches for professor review.
 *
 * Logs an audit summary at the end so we can spot when an upload extracted
 * topics that don't exist in the course taxonomy.
 */
async function linkToCourseTaxonomy(materialId: string, courseId: string | null): Promise<void> {
  if (!courseId) return;

  const [courseTopics, courseConcepts, matTopics, matConcepts] = await Promise.all([
    db.topic.findMany({ where: { courseId }, select: { id: true, name: true } }),
    db.concept.findMany({ where: { courseId }, select: { id: true, name: true } }),
    db.materialTopicEntry.findMany({ where: { materialId }, select: { id: true, name: true, linkSource: true } }),
    db.materialConceptEntry.findMany({ where: { materialId }, select: { id: true, name: true, linkSource: true } }),
  ]);

  const topicNameMap = new Map(courseTopics.map((t) => [t.name.toLowerCase(), t.id]));
  const conceptNameMap = new Map(courseConcepts.map((c) => [c.name.toLowerCase(), c.id]));

  let topicExact = 0,
    topicFuzzy = 0,
    topicUnlinked = 0;
  for (const mt of matTopics) {
    // Don't override a manual link
    if (mt.linkSource === "MANUAL") continue;

    const exactId = topicNameMap.get(mt.name.toLowerCase());
    if (exactId) {
      await db.materialTopicEntry.update({
        where: { id: mt.id },
        data: { courseTopicId: exactId, linkSource: "EXACT", linkConfidence: 1 },
      });
      topicExact++;
      continue;
    }
    const fuzzy = findFuzzyMatchWithScore(mt.name, topicNameMap);
    if (fuzzy) {
      await db.materialTopicEntry.update({
        where: { id: mt.id },
        data: { courseTopicId: fuzzy.id, linkSource: "FUZZY", linkConfidence: fuzzy.score },
      });
      topicFuzzy++;
    } else {
      await db.materialTopicEntry.update({
        where: { id: mt.id },
        data: { courseTopicId: null, linkSource: "UNLINKED", linkConfidence: 0 },
      });
      topicUnlinked++;
    }
  }

  let conceptExact = 0,
    conceptFuzzy = 0,
    conceptUnlinked = 0;
  for (const mc of matConcepts) {
    if (mc.linkSource === "MANUAL") continue;

    const exactId = conceptNameMap.get(mc.name.toLowerCase());
    if (exactId) {
      await db.materialConceptEntry.update({
        where: { id: mc.id },
        data: { courseConceptId: exactId, linkSource: "EXACT", linkConfidence: 1 },
      });
      conceptExact++;
      continue;
    }
    const fuzzy = findFuzzyMatchWithScore(mc.name, conceptNameMap);
    if (fuzzy) {
      await db.materialConceptEntry.update({
        where: { id: mc.id },
        data: { courseConceptId: fuzzy.id, linkSource: "FUZZY", linkConfidence: fuzzy.score },
      });
      conceptFuzzy++;
    } else {
      await db.materialConceptEntry.update({
        where: { id: mc.id },
        data: { courseConceptId: null, linkSource: "UNLINKED", linkConfidence: 0 },
      });
      conceptUnlinked++;
    }
  }

  logger.info("Material taxonomy linking complete", {
    materialId,
    courseId,
    topicExact,
    topicFuzzy,
    topicUnlinked,
    conceptExact,
    conceptFuzzy,
    conceptUnlinked,
  });
}

/**
 * Same string-distance match as before but returns the score so we can
 * persist linkConfidence.
 */
function findFuzzyMatchWithScore(
  name: string,
  nameMap: Map<string, string>,
): { id: string; score: number } | null {
  const lower = name.toLowerCase();
  let best: { id: string; score: number } | null = null;
  for (const [key, id] of nameMap) {
    if (key.includes(lower) || lower.includes(key)) {
      // substring inclusion is treated as 0.95 confidence
      if (!best || best.score < 0.95) best = { id, score: 0.95 };
      continue;
    }
    const similarity = jaroWinkler(lower, key);
    if (similarity > 0.85 && (!best || best.score < similarity)) {
      best = { id, score: similarity };
    }
  }
  return best;
}

function jaroWinkler(s1: string, s2: string): number {
  if (s1 === s2) return 1;
  const maxDist = Math.floor(Math.max(s1.length, s2.length) / 2) - 1;
  if (maxDist < 0) return 0;
  const s1Matches = new Array(s1.length).fill(false);
  const s2Matches = new Array(s2.length).fill(false);
  let matches = 0;
  let transpositions = 0;

  for (let i = 0; i < s1.length; i++) {
    const start = Math.max(0, i - maxDist);
    const end = Math.min(i + maxDist + 1, s2.length);
    for (let j = start; j < end; j++) {
      if (s2Matches[j] || s1[i] !== s2[j]) continue;
      s1Matches[i] = s2Matches[j] = true;
      matches++;
      break;
    }
  }
  if (matches === 0) return 0;

  let k = 0;
  for (let i = 0; i < s1.length; i++) {
    if (!s1Matches[i]) continue;
    while (!s2Matches[k]) k++;
    if (s1[i] !== s2[k]) transpositions++;
    k++;
  }
  const jaro = (matches / s1.length + matches / s2.length + (matches - transpositions / 2) / matches) / 3;
  let prefix = 0;
  for (let i = 0; i < Math.min(4, Math.min(s1.length, s2.length)); i++) {
    if (s1[i] === s2[i]) prefix++;
    else break;
  }
  return jaro + prefix * 0.1 * (1 - jaro);
}

// ── Related Materials Detection ──

async function detectRelatedMaterials(materialId: string, userId: string, courseId: string | null): Promise<void> {
  const material = await db.material.findUnique({
    where: { id: materialId },
    include: {
      materialTopics: { select: { name: true } },
      materialConcepts: { select: { name: true } },
    },
  });
  if (!material) return;

  const topicNames = material.materialTopics.map((t) => t.name.toLowerCase());
  const conceptNames = material.materialConcepts.map((c) => c.name.toLowerCase());
  if (topicNames.length === 0 && conceptNames.length === 0) return;

  const where: Record<string, unknown> = {
    id: { not: materialId },
    processingStatus: "READY",
    analysisStatus: "COMPLETED",
  };
  if (courseId) {
    where.OR = [{ courseId }, { userId }];
  } else {
    where.userId = userId;
  }

  const candidates = await db.material.findMany({
    where,
    include: {
      materialTopics: { select: { name: true } },
      materialConcepts: { select: { name: true } },
    },
    take: 50,
  });

  await db.materialRelationship.deleteMany({ where: { fromMaterialId: materialId } });

  for (const candidate of candidates) {
    const candTopics = candidate.materialTopics.map((t) => t.name.toLowerCase());
    const candConcepts = candidate.materialConcepts.map((c) => c.name.toLowerCase());

    const topicOverlap = topicNames.filter((t) => candTopics.includes(t)).length;
    const conceptOverlap = conceptNames.filter((c) => candConcepts.includes(c)).length;
    const totalOverlap = topicOverlap + conceptOverlap;
    const totalUnion = new Set([...topicNames, ...candTopics, ...conceptNames, ...candConcepts]).size;

    if (totalOverlap === 0 || totalUnion === 0) continue;

    const strength = totalOverlap / totalUnion;
    if (strength < 0.15) continue;

    let relationType = "RELATED";
    if (strength > 0.6) relationType = "COVERS_SAME_TOPIC";
    else if (topicOverlap > 0 && conceptOverlap === 0) relationType = "TOPIC_OVERLAP";
    else if (conceptOverlap > 0 && topicOverlap === 0) relationType = "CONCEPT_OVERLAP";

    const reason = `${topicOverlap} shared topics, ${conceptOverlap} shared concepts`;

    await db.materialRelationship.upsert({
      where: {
        fromMaterialId_toMaterialId_relationType: {
          fromMaterialId: materialId,
          toMaterialId: candidate.id,
          relationType,
        },
      },
      update: { strength, reason },
      create: { fromMaterialId: materialId, toMaterialId: candidate.id, relationType, strength, reason },
    });
  }
}

// ── Fallback ──

function buildFallbackAnalysis(
  title: string,
  chunks: Pick<MaterialChunk, "text" | "sectionTitle" | "chunkIndex">[]
): MaterialAnalysisResult {
  const sections = new Map<string, string[]>();
  for (const chunk of chunks) {
    const key = chunk.sectionTitle ?? "General";
    const list = sections.get(key) ?? [];
    list.push(chunk.text.slice(0, 200));
    sections.set(key, list);
  }

  const topics: ExtractedTopic[] = [];
  let idx = 0;
  for (const [name] of sections) {
    if (name === "General" && sections.size > 1) continue;
    topics.push({
      name,
      description: `Section detected from document headings`,
      parentTopic: null,
      importance: idx < 3 ? "HIGH" : "MEDIUM",
      isInferred: true,
      subtopics: [],
    });
    idx++;
  }

  const totalText = chunks.map((c) => c.text).join(" ");
  const wordCount = totalText.split(/\s+/).length;

  return {
    shortSummary: `Material "${title}" containing ${wordCount.toLocaleString()} words across ${chunks.length} sections.`,
    detailedSummary: `This material was processed without AI enrichment. It contains ${chunks.length} text chunks organized into ${sections.size} section(s). Topics were inferred from document headings and structure. For complete AI analysis, ensure an OpenAI API key is configured.`,
    keyTakeaways: Array.from(sections.keys()).slice(0, 5).map((s) => `Review section: ${s}`),
    topics,
    concepts: [],
    factsAndFormulas: [],
    likelyTestablePoints: [],
    studyPriority: "MEDIUM",
    difficultyLevel: "MIXED",
    confidenceScore: 0.2,
    completenessScore: 0.3,
    completenessWarnings: [
      "Analysis generated without AI — topic detection is based on headings only.",
      "Concepts, definitions, and testable content were not extracted.",
    ],
    contentCategory: inferCategoryFromTitle(title),
    contentTags: Array.from(sections.keys()).filter((k) => k !== "General").slice(0, 5),
    learningObjectives: [],
    recommendedUses: ["SUPPLEMENTARY"],
    prerequisiteTopics: [],
    assessmentRelevance: { examLikelihood: "MEDIUM", questionTypes: [], testableDepth: "Unknown — AI analysis required" },
    estimatedStudyMins: estimateStudyTime(chunks),
    moduleDetected: null,
    chapterDetected: null,
    keyQuestions: [],
    materialType: "OTHER",
  };
}

// ── Auto-organization ──

const FOLDER_COLORS: Record<string, string> = {
  math: "#3b82f6", science: "#10b981", history: "#f59e0b", literature: "#8b5cf6",
  engineering: "#6366f1", business: "#ec4899", computer: "#06b6d4", biology: "#22c55e",
  chemistry: "#f97316", physics: "#6366f1", economics: "#eab308", psychology: "#a855f7",
  default: "#64748b",
};

function pickFolderColor(category: string): string {
  const lower = category.toLowerCase();
  for (const [key, color] of Object.entries(FOLDER_COLORS)) {
    if (key !== "default" && lower.includes(key)) return color;
  }
  return FOLDER_COLORS.default;
}

function inferCategoryFromTitle(title: string): string {
  const lower = title.toLowerCase();
  const patterns: [RegExp, string][] = [
    [/\b(calc(ulus)?|algebra|geometry|math|trig(onometry)?|statistics)\b/, "Mathematics"],
    [/\b(physic(s)?|mechanics|thermodynamics|electromagnetism)\b/, "Physics"],
    [/\b(chem(istry)?|organic|inorganic|biochem)\b/, "Chemistry"],
    [/\b(bio(logy)?|genetics|ecology|anatomy|cell)\b/, "Biology"],
    [/\b(comput(er|ing)|programming|algorithm|software|data\s*struct)\b/, "Computer Science"],
    [/\b(econ(omics)?|macro|micro|finance|accounting)\b/, "Economics"],
    [/\b(psych(ology)?|cognitive|behavioral|neuroscience)\b/, "Psychology"],
    [/\b(hist(ory)?|civil\s*war|revolution|ancient|medieval)\b/, "History"],
    [/\b(english|literature|writing|grammar|rhetoric)\b/, "Literature"],
    [/\b(engineer(ing)?|circuit|signal|mechanical)\b/, "Engineering"],
  ];
  for (const [regex, cat] of patterns) {
    if (regex.test(lower)) return cat;
  }
  return "General";
}

function inferMaterialType(aiType: string, fileName: string): "TEXTBOOK" | "SLIDES" | "VIDEO" | "ARTICLE" | "NOTES" | "PRACTICE_SET" | "OTHER" {
  const valid = new Set(["TEXTBOOK", "SLIDES", "VIDEO", "ARTICLE", "NOTES", "PRACTICE_SET", "OTHER"]);
  if (valid.has(aiType)) return aiType as "TEXTBOOK" | "SLIDES" | "VIDEO" | "ARTICLE" | "NOTES" | "PRACTICE_SET" | "OTHER";
  const lower = fileName.toLowerCase();
  if (/slide|ppt|presentation/i.test(lower)) return "SLIDES";
  if (/textbook|chapter/i.test(lower)) return "TEXTBOOK";
  if (/note|lecture/i.test(lower)) return "NOTES";
  if (/practice|exercise|problem/i.test(lower)) return "PRACTICE_SET";
  if (/article|paper|journal/i.test(lower)) return "ARTICLE";
  return "OTHER";
}

function estimateStudyTime(chunks: Pick<MaterialChunk, "text">[]): number {
  const totalWords = chunks.reduce((sum, c) => sum + c.text.split(/\s+/).length, 0);
  return Math.max(5, Math.round(totalWords / 200));
}

async function autoOrganizeMaterial(
  materialId: string,
  userId: string,
  analysis: MaterialAnalysisResult
): Promise<void> {
  const category = analysis.contentCategory;
  if (!category || category === "General") return;

  const material = await db.material.findUnique({
    where: { id: materialId },
    select: { folderId: true, courseId: true },
  });

  if (material?.folderId) return;

  let folder = await db.materialFolder.findFirst({
    where: { userId, name: category, parentId: null },
  });

  if (!folder) {
    folder = await db.materialFolder.create({
      data: {
        userId,
        courseId: material?.courseId ?? undefined,
        name: category,
        color: pickFolderColor(category),
      },
    });
  }

  await db.material.update({
    where: { id: materialId },
    data: { folderId: folder.id },
  });
}

// ── Helpers ──

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// ── Retrieval helpers for downstream consumers ──

export async function getMaterialInsight(materialId: string) {
  return db.materialInsight.findUnique({ where: { materialId } });
}

export async function getMaterialTopics(materialId: string) {
  return db.materialTopicEntry.findMany({ where: { materialId }, orderBy: { sortOrder: "asc" } });
}

export async function getMaterialConcepts(materialId: string) {
  return db.materialConceptEntry.findMany({ where: { materialId } });
}

export async function getInsightsForMaterials(materialIds: string[]) {
  if (materialIds.length === 0) return { insights: [], topics: [], concepts: [] };

  const [insights, topics, concepts] = await Promise.all([
    db.materialInsight.findMany({ where: { materialId: { in: materialIds } } }),
    db.materialTopicEntry.findMany({ where: { materialId: { in: materialIds } }, orderBy: { sortOrder: "asc" } }),
    db.materialConceptEntry.findMany({ where: { materialId: { in: materialIds } } }),
  ]);

  return { insights, topics, concepts };
}
