import type { RetrievedChunk } from "@/lib/services/retrieval";

// ───────────────────────────────────────────────────────────────────────────
//  assessment-quality.ts
//
//  Two guard rails that together kill the "Based on 'ANNOUNCEMENTS': Explain
//  the key concepts covered in this section" garbage output:
//
//  1. CHUNK QUALITY FILTER — runs BEFORE the LLM sees anything. Rejects
//     announcements, slide titles, logistics, page footers, broken OCR, and
//     headings-with-no-body. Chunks that pass are scored for question-
//     worthiness so the generator prefers substantive content.
//
//  2. QUESTION VALIDATOR — runs AFTER the LLM returns. Rejects any question
//     that uses a generic template, refers to "this section" / "the material"
//     without naming a real concept, has an empty answer key, or is obviously
//     junk. Bad questions are dropped so the caller can re-ask or pad from
//     higher-quality candidates.
//
//  Both layers are deterministic. The LLM is the smart part; these are the
//  "you can't be dumber than this" floor.
// ───────────────────────────────────────────────────────────────────────────

// ── Chunk quality filter ───────────────────────────────────────────────────

export interface ChunkQualityScore {
  chunkId: string;
  score: number;
  /** Human-readable reasons if the chunk failed or scored low. */
  reasons: string[];
  /** True when the chunk should be excluded from generation entirely. */
  rejected: boolean;
}

export interface ScoredChunk {
  chunk: RetrievedChunk;
  quality: ChunkQualityScore;
}

/** Known non-academic headings that should never seed a question. Matched
 *  case-insensitively against the full trimmed section title. */
const JUNK_SECTION_TITLES = new Set([
  "announcements",
  "logistics",
  "contents",
  "table of contents",
  "acknowledgments",
  "acknowledgements",
  "references",
  "bibliography",
  "index",
  "appendix",
  "preface",
  "foreword",
  "about the authors",
  "about the author",
  "copyright",
  "legal",
  "disclaimer",
  "cover",
  "title page",
  "general",
  "overview",
  "introduction",
  "summary",
  "conclusion",
  "questions",
  "exercises",
  "homework",
  "syllabus",
  "grading",
  "office hours",
  "schedule",
  "welcome",
  "agenda",
  "outline",
  "motivation",
  "roadmap",
  "what's next",
  "next class",
]);

/** Phrases that indicate a chunk is administrative rather than academic. */
const ADMIN_PHRASES = [
  /\boffice hours?\b/i,
  /\bdue (date|by|on)\b/i,
  /\bsubmit (via|on|by|to)\b/i,
  /\bcanvas\b.*\b(upload|submit|portal)\b/i,
  /\bno class\b/i,
  /\bholiday\b/i,
  /\bmidterm date\b/i,
  /\bquiz date\b/i,
  /\bexam date\b/i,
  /\btyped (up|notes)\b/i,
  /\bsyllabus\b/i,
  /\bemail\s+me\b/i,
  /\bsee you\b/i,
  /\bclass cancell?ed\b/i,
];

/**
 * Score a chunk for question-worthiness and flag it for rejection if it
 * looks like non-academic or structurally broken content.
 *
 * Deterministic and cheap — safe to run over every candidate chunk before
 * the LLM pass.
 */
export function scoreChunkQuality(chunk: RetrievedChunk): ChunkQualityScore {
  const reasons: string[] = [];
  let score = 1.0;
  const text = chunk.text.trim();
  const textLen = text.length;
  const wordCount = text.split(/\s+/).filter(Boolean).length;

  // 1) Title / heading in the junk set -----------------------------------
  const sectionLower = (chunk.sectionTitle ?? "").trim().toLowerCase();
  if (sectionLower && JUNK_SECTION_TITLES.has(sectionLower)) {
    reasons.push(`section "${chunk.sectionTitle}" is non-academic`);
    score -= 0.8;
  }

  // 2) Very short chunks can't support a real question -------------------
  if (wordCount < 25) {
    reasons.push(`only ${wordCount} words (too short for a real question)`);
    score -= 0.5;
  }
  if (textLen < 80) {
    reasons.push("text too short");
    score -= 0.3;
  }

  // 3) Header-only chunks (text is basically the same as sectionTitle) ---
  if (sectionLower && textLen < sectionLower.length + 40) {
    reasons.push("chunk is a heading with no substantive body");
    score -= 0.6;
  }

  // 4) ALL-CAPS slide titles without real content ------------------------
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length > 10) {
    const upper = letters.replace(/[^A-Z]/g, "");
    const upperRatio = upper.length / letters.length;
    if (upperRatio > 0.8 && wordCount < 40) {
      reasons.push("mostly-uppercase slide title");
      score -= 0.5;
    }
  }

  // 5) Administrative / logistics language -------------------------------
  for (const re of ADMIN_PHRASES) {
    if (re.test(text)) {
      reasons.push("contains administrative/logistics language");
      score -= 0.4;
      break;
    }
  }

  // 6) Extremely low alphabetic density (OCR junk, symbol-only output) ---
  if (textLen > 0) {
    const alphaCount = (text.match(/[A-Za-z]/g) ?? []).length;
    const alphaRatio = alphaCount / textLen;
    if (alphaRatio < 0.35) {
      reasons.push("low alphabetic density (probable OCR noise)");
      score -= 0.5;
    }
  }

  // 7) Duplicate-line chunks (title pages, headers/footers) --------------
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length > 2) {
    const unique = new Set(lines);
    if (unique.size / lines.length < 0.55) {
      reasons.push("many duplicate lines (likely a header/footer block)");
      score -= 0.3;
    }
  }

  // 8) Signal bonus: chunks that look like definitions / procedures /
  //    explanations get a boost so they outrank bland prose.
  if (
    /\bis (a|an|the)\s+[a-z]/i.test(text) ||
    /\brefers? to\b/i.test(text) ||
    /\bdefined as\b/i.test(text)
  ) {
    score += 0.15;
  }
  if (/\bstep\s*\d/i.test(text) || /\balgorithm\b/i.test(text)) {
    score += 0.1;
  }
  if (/[=+\-/*^∑∫√]/.test(text) && wordCount > 20) {
    score += 0.05;
  }

  // 9) Boost chunks that the retriever flagged as topic-grounded ---------
  if ((chunk.matchReasons?.length ?? 0) > 0) {
    score += 0.1;
  }
  if (chunk.topicImportance === "HIGH") score += 0.1;

  const finalScore = Math.max(0, Math.min(1.5, score));
  return {
    chunkId: chunk.id,
    score: finalScore,
    reasons,
    rejected: finalScore < 0.35,
  };
}

/**
 * Filter + rank a set of retrieved chunks for assessment generation. Returns
 * `{ kept, rejected, total }` so the caller can log how aggressively the
 * gate fired (and the professor UI can eventually show it).
 */
export function filterChunksForGeneration(chunks: RetrievedChunk[]): {
  kept: ScoredChunk[];
  rejected: ScoredChunk[];
  total: number;
} {
  const scored = chunks.map((c) => ({ chunk: c, quality: scoreChunkQuality(c) }));
  const kept: ScoredChunk[] = [];
  const rejected: ScoredChunk[] = [];
  for (const s of scored) {
    if (s.quality.rejected) rejected.push(s);
    else kept.push(s);
  }
  kept.sort((a, b) => b.quality.score - a.quality.score);
  return { kept, rejected, total: chunks.length };
}

// ── Question validator ────────────────────────────────────────────────────

export interface QuestionValidationIssue {
  code:
    | "generic_template"
    | "vague_scope"
    | "missing_concept_reference"
    | "empty_answer"
    | "placeholder_explanation"
    | "trivially_short"
    | "prompt_too_short"
    | "unanswerable_mc"
    | "duplicate"
    | "schema_violation"
    | "type_mismatch"
    | "difficulty_mismatch";
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: QuestionValidationIssue[];
}

/** Banned phrases that match our old template-style questions. Any question
 *  whose prompt matches one of these is rejected on sight. */
const BANNED_PROMPT_PHRASES = [
  /explain the key concepts covered/i,
  /describe (the )?(key )?concepts covered/i,
  /based on ["“'][^"”']+["”']\s*[:.]?\s*(explain|describe|summariz)/i,
  /explain (the|this)\s+(section|material|content|chunk|text|document)\b/i,
  /summariz[e|e] (this|the)\s+(section|material|content)\b/i,
  /what is (this|the)\s+(section|material|content)\s+about/i,
  /discuss (this|the)\s+(section|material|content)\b/i,
  /tell (me|us)\s+(about|what)/i,
  /in your own words,?\s+(explain|describe|summariz)\s+(this|the)\s+(section|material)/i,
  /^explain the (section|material|content)/i,
];

/** A "vague scope" word that strongly suggests a low-specificity prompt when
 *  the prompt doesn't also name a real concept. */
const VAGUE_SCOPE_WORDS = [
  /\bthis section\b/i,
  /\bthe material\b/i,
  /\bthe document\b/i,
  /\bthis chunk\b/i,
  /\bthis page\b/i,
  /\bthe content\b/i,
  /\bthis content\b/i,
  /\bthis chapter\b/i,
  /\bthis reading\b/i,
];

export interface ValidatableQuestion {
  type: string;
  prompt: string;
  explanation?: string | null;
  options?: string[] | null;
  answerKey?: unknown;
  concept?: string;
  topic?: string;
  difficulty?: string;
}

/** Optional plan-conformance checks used by the question-critic's programmatic
 *  layer. When supplied, `validateQuestion` also fails on type/difficulty
 *  mismatches against the assigned QuestionPlan slot. */
export interface PlanExpectations {
  expectedType?: string;
  expectedDifficulty?: string;
}

// ── Per-type schema enforcement ────────────────────────────────────────────
//
// Every question type has a required shape. Violations are structural bugs
// (generator produced the wrong shape), not quality issues — they should
// never reach a student. Called from validateQuestion() as rule 0.

function enforceQuestionSchema(q: ValidatableQuestion): QuestionValidationIssue[] {
  const issues: QuestionValidationIssue[] = [];
  const ak = (q.answerKey && typeof q.answerKey === "object"
    ? q.answerKey
    : {}) as Record<string, unknown>;

  switch (q.type) {
    case "TRUE_FALSE": {
      // Must have exactly 2 options resembling True/False, OR answerKey.correct boolean.
      const hasCorrectBool = typeof ak.correct === "boolean";
      const hasCorrectIndex = typeof ak.correctIndex === "number" && ak.correctIndex >= 0 && ak.correctIndex <= 1;
      if (!hasCorrectBool && !hasCorrectIndex) {
        issues.push({ code: "schema_violation", message: "TRUE_FALSE needs answerKey.correct (boolean) or answerKey.correctIndex (0|1)" });
      }
      // If options exist, must be exactly 2.
      if (Array.isArray(q.options) && q.options.length !== 0 && q.options.length !== 2) {
        issues.push({ code: "schema_violation", message: `TRUE_FALSE must have exactly 2 options, got ${q.options.length}` });
      }
      break;
    }
    case "MULTIPLE_CHOICE": {
      if (!Array.isArray(q.options) || q.options.length < 3 || q.options.length > 6) {
        issues.push({ code: "schema_violation", message: `MULTIPLE_CHOICE needs 3-6 options, got ${q.options?.length ?? 0}` });
      }
      if (typeof ak.correctIndex !== "number") {
        issues.push({ code: "schema_violation", message: "MULTIPLE_CHOICE needs answerKey.correctIndex (number)" });
      } else if (Array.isArray(q.options) && (ak.correctIndex < 0 || ak.correctIndex >= q.options.length)) {
        issues.push({ code: "schema_violation", message: `correctIndex ${ak.correctIndex} out of bounds for ${q.options.length} options` });
      }
      // All options must be non-empty and distinct.
      if (Array.isArray(q.options)) {
        const trimmed = q.options.map((o) => (o ?? "").trim());
        if (trimmed.some((o) => o.length === 0)) {
          issues.push({ code: "schema_violation", message: "MULTIPLE_CHOICE has empty option(s)" });
        }
        if (new Set(trimmed.map((o) => o.toLowerCase())).size !== trimmed.length) {
          issues.push({ code: "schema_violation", message: "MULTIPLE_CHOICE has duplicate options" });
        }
      }
      break;
    }
    case "MULTIPLE_SELECT": {
      if (!Array.isArray(q.options) || q.options.length < 3) {
        issues.push({ code: "schema_violation", message: `MULTIPLE_SELECT needs ≥3 options, got ${q.options?.length ?? 0}` });
      }
      if (!Array.isArray(ak.correctIndices) || (ak.correctIndices as unknown[]).length === 0) {
        issues.push({ code: "schema_violation", message: "MULTIPLE_SELECT needs answerKey.correctIndices (non-empty array)" });
      }
      break;
    }
    case "SHORT_ANSWER": {
      // Must have an expected answer or accepted answers list.
      const hasExpected = typeof ak.expectedAnswer === "string" && (ak.expectedAnswer as string).trim().length > 0;
      const hasAccepted = Array.isArray(ak.acceptedAnswers) && (ak.acceptedAnswers as unknown[]).length > 0;
      if (!hasExpected && !hasAccepted) {
        issues.push({ code: "schema_violation", message: "SHORT_ANSWER needs answerKey.expectedAnswer or .acceptedAnswers" });
      }
      break;
    }
    case "LONG_ANSWER": {
      const hasRubric = Array.isArray(ak.rubricPoints) && (ak.rubricPoints as unknown[]).length > 0;
      if (!hasRubric) {
        issues.push({ code: "schema_violation", message: "LONG_ANSWER needs answerKey.rubricPoints" });
      }
      break;
    }
    // Unknown types pass through — don't block extensibility.
  }

  return issues;
}

export function validateQuestion(
  q: ValidatableQuestion,
  options?: { seenPrompts?: Set<string>; plan?: PlanExpectations }
): ValidationResult {
  const issues: QuestionValidationIssue[] = [];

  // 0) Per-type schema enforcement ----------------------------------------
  //    Structural: wrong shape = instant reject. Catches T/F without
  //    boolean answer, MC with wrong option count, SA without expected
  //    answer, etc. This is the "you can't be dumber than this" floor.
  issues.push(...enforceQuestionSchema(q));

  // 0.5) Plan conformance — only when the caller (critic) passes a slot ----
  //    The default caller (post-generation validator) doesn't pass this,
  //    so the existing behaviour is preserved for v1 pipeline assessments.
  if (options?.plan) {
    const { expectedType, expectedDifficulty } = options.plan;
    if (expectedType && q.type !== expectedType) {
      issues.push({
        code: "type_mismatch",
        message: `expected type ${expectedType} but got ${q.type}`,
      });
    }
    if (expectedDifficulty && q.difficulty && q.difficulty !== expectedDifficulty) {
      issues.push({
        code: "difficulty_mismatch",
        message: `expected difficulty ${expectedDifficulty} but got ${q.difficulty}`,
      });
    }
  }

  const prompt = (q.prompt ?? "").trim();
  const promptLen = prompt.length;
  const words = prompt.split(/\s+/).filter(Boolean);

  // 1) Banned template phrases --------------------------------------------
  for (const re of BANNED_PROMPT_PHRASES) {
    if (re.test(prompt)) {
      issues.push({
        code: "generic_template",
        message: "prompt matches a banned generic template",
      });
      break;
    }
  }

  // 2) Very short prompts --------------------------------------------------
  //    Relaxed: 15 chars / 4 words still lets "What does MIPS $sp do?" pass.
  //    Template garbage is caught by rule 1 regardless of length.
  if (promptLen < 15 || words.length < 4) {
    issues.push({ code: "prompt_too_short", message: "prompt is too short" });
  }

  // 3) Vague scope without a real concept anchor --------------------------
  const vagueHit = VAGUE_SCOPE_WORDS.some((re) => re.test(prompt));
  const topicRef = (q.topic ?? "").trim();
  const conceptRef = (q.concept ?? "").trim();
  const namesAnchor =
    (topicRef && prompt.toLowerCase().includes(topicRef.toLowerCase())) ||
    (conceptRef && prompt.toLowerCase().includes(conceptRef.toLowerCase()));
  if (vagueHit && !namesAnchor) {
    issues.push({
      code: "vague_scope",
      message: 'prompt says "this section/material" without naming a concept',
    });
  }

  // 4) Must reference a concrete noun-phrase ------------------------------
  //    Heuristic: a prompt should either reference a named concept via its
  //    topic/concept metadata, contain a quoted term, contain an obvious
  //    technical token (ALU, PC, $sp, MIPS, lw), contain a capitalised
  //    multi-word term, OR contain a substantive content word that isn't a
  //    pure function word. We only apply this check to VERY SHORT prompts
  //    (< 7 words) — longer prompts are assumed to be naming something.
  //    This keeps real lower-case concept questions like
  //    "What is the difference between volatile and non-volatile memory?"
  //    passing.
  if (words.length < 7 && !namesAnchor) {
    const hasCapitalisedTerm = /[A-Z][a-zA-Z]+(\s+[A-Z][a-zA-Z]+)+/.test(prompt);
    const hasQuotedTerm = /["“'][^"”']{3,}["”']/.test(prompt);
    const hasTechnicalToken = /[\w]+\([^)]*\)|[A-Z0-9_]{3,}|\$[a-z]{1,4}/.test(prompt);
    const hasSubstantiveNoun = words.some(
      (w) => w.length >= 6 && !/^(this|that|these|those|which|where|when|their|there)$/i.test(w)
    );
    if (!hasCapitalisedTerm && !hasQuotedTerm && !hasTechnicalToken && !hasSubstantiveNoun) {
      issues.push({
        code: "missing_concept_reference",
        message: "prompt does not reference a specific concept/term",
      });
    }
  }

  // 5) Empty answer key ---------------------------------------------------
  if (q.answerKey === null || q.answerKey === undefined) {
    issues.push({ code: "empty_answer", message: "answerKey is missing" });
  } else if (typeof q.answerKey === "object") {
    const ak = q.answerKey as Record<string, unknown>;
    const hasMC = typeof ak.correctIndex === "number";
    const hasMS =
      Array.isArray(ak.correctIndices) &&
      (ak.correctIndices as unknown[]).length > 0;
    const hasTF = typeof ak.correct === "boolean";
    const hasSA =
      Array.isArray(ak.acceptedAnswers) &&
      (ak.acceptedAnswers as unknown[]).length > 0 &&
      (ak.acceptedAnswers as unknown[]).some(
        (a) => typeof a === "string" && a.trim().length > 2
      );
    const hasLA =
      Array.isArray(ak.rubricPoints) &&
      (ak.rubricPoints as unknown[]).length > 0;
    if (!hasMC && !hasMS && !hasTF && !hasSA && !hasLA) {
      issues.push({
        code: "empty_answer",
        message: "answerKey has no usable values",
      });
    }
  }

  // 6) MC questions must have 2+ options ---------------------------------
  if (q.type === "MULTIPLE_CHOICE" || q.type === "MULTIPLE_SELECT") {
    if (!Array.isArray(q.options) || q.options.length < 2) {
      issues.push({
        code: "unanswerable_mc",
        message: `${q.type} needs options`,
      });
    }
  }

  // 7) Explanation is just the prompt echoed back --------------------------
  const expl = (q.explanation ?? "").trim();
  if (expl) {
    if (expl === prompt || expl.length < 15) {
      issues.push({
        code: "placeholder_explanation",
        message: "explanation is missing or duplicates the prompt",
      });
    }
  }

  // 8) Duplicate detection ------------------------------------------------
  if (options?.seenPrompts) {
    const key = prompt.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 120);
    if (options.seenPrompts.has(key)) {
      issues.push({ code: "duplicate", message: "prompt duplicates another in this assessment" });
    }
    options.seenPrompts.add(key);
  }

  return { valid: issues.length === 0, issues };
}

/**
 * Validate a batch of questions, returning the filtered list plus a
 * per-question issues map so the caller can log which items were rejected
 * and why.
 */
export function validateQuestions<T extends ValidatableQuestion>(
  questions: T[]
): {
  accepted: T[];
  rejected: { question: T; issues: QuestionValidationIssue[] }[];
} {
  const seen = new Set<string>();
  const accepted: T[] = [];
  const rejected: { question: T; issues: QuestionValidationIssue[] }[] = [];
  for (const q of questions) {
    const r = validateQuestion(q, { seenPrompts: seen });
    if (r.valid) accepted.push(q);
    else rejected.push({ question: q, issues: r.issues });
  }
  return { accepted, rejected };
}
