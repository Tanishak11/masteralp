import { z } from "zod/v4";
import { logger } from "@/lib/logger";
import {
  getGenerationAIProvider,
  type AIProvider,
} from "@/lib/ai/provider";
import {
  buildSyllabusSystemPrompt,
  buildSyllabusUserPrompt,
  buildSparseWeeksEnrichmentPrompt,
  buildSparseDeliverablesEnrichmentPrompt,
  type SyllabusPromptHints,
} from "@/lib/services/prompts/syllabus-prompts";
import type {
  ParsedSyllabus,
  ParsedWeek,
  ParsedLesson,
  ParsedKeyDate,
  ParseQualityReport,
  SyllabusMaterializationWarning,
} from "@/lib/types/syllabus";

// ───────────────────────────────────────────────────────────────────────────
//  syllabus-parser.ts
//
//  Stage 1 of the syllabus pipeline: raw text → structured ParsedSyllabus.
//
//  One LLM call (gpt-4.1, json mode). On JSON parse failure we retry once
//  with a stricter reminder — same pattern as teaching-content generators
//  would use. The result is a flat, strings-only DTO; the linker (stage 2)
//  resolves extracted entity names against the course taxonomy and the
//  materializer (stage 3) persists it.
// ───────────────────────────────────────────────────────────────────────────

const LESSON_KIND_VALUES = [
  "LECTURE",
  "DISCUSSION",
  "LAB",
  "RECITATION",
  "EXAM",
  "HOLIDAY",
  "REVIEW",
  "OTHER",
] as const;

const KEY_DATE_TYPE_VALUES = [
  "EXAM",
  "MIDTERM",
  "FINAL",
  "ASSIGNMENT_DUE",
  "PROJECT_DUE",
  "HOLIDAY",
  "BREAK",
  "DROP_DEADLINE",
  "OTHER",
] as const;

/** zod schema for the LLM output. Coercions keep the parser forgiving of
 *  slightly-off JSON (e.g. numeric strings for weekNumber) without
 *  accepting outright garbage.
 *
 *  Phase A changes:
 *    - week startDate/endDate still technically nullable at the Zod level
 *      (for backward-compat with older saved parses being re-validated),
 *      but the SYSTEM PROMPT now demands the LLM never emit null here.
 *      `validateParseQuality` catches null dates post-Zod and triggers
 *      enrichment.
 *    - New lesson fields: readings, learningOutcomes, prerequisiteConcepts
 *    - New week fields: textbookChapters, estimatedStudentHours
 *    - New keyDate field: coverage
 *    - New course fields: officeHours, gradingPolicy
 */
const readingSchema = z.object({
  source: z.string().min(1),
  chapters: z.string().nullable().catch(null),
  pages: z.string().nullable().catch(null),
  priority: z
    .enum(["required", "recommended", "optional"] as const)
    .catch("required"),
});

const lessonSchema = z.object({
  lessonNumber: z.coerce.number().int().min(1),
  globalLessonNumber: z.coerce.number().int().nullable().catch(null),
  kind: z.enum(LESSON_KIND_VALUES).catch("LECTURE"),
  title: z.string().min(1),
  summary: z.string().nullable().catch(null),
  scheduledAt: z.string().nullable().catch(null),
  durationMinutes: z.coerce.number().int().nullable().catch(null),
  topics: z.array(z.string()).default([]),
  concepts: z.array(z.string()).default([]),
  objectives: z.array(z.string()).default([]),
  readings: z.array(readingSchema).default([]),
  learningOutcomes: z.array(z.string()).default([]),
  prerequisiteConcepts: z.array(z.string()).default([]),
});

const weekSchema = z.object({
  weekNumber: z.coerce.number().int().min(1),
  startDate: z.string().nullable().catch(null),
  endDate: z.string().nullable().catch(null),
  title: z.string().nullable().catch(null),
  theme: z.string().nullable().catch(null),
  isBreak: z.boolean().catch(false),
  lessons: z.array(lessonSchema).default([]),
  textbookChapters: z.array(z.string()).default([]),
  estimatedStudentHours: z.coerce.number().int().nullable().catch(null),
});

/** Coerce "30%", "30 %", "0.30", 0.3, "0.3" all to 0.30 in 0..1 range.
 *  Returns null when the input is unparseable — caller stores null and the
 *  UI falls back to `weightDisplay` text. */
function coerceWeightFraction(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number" && Number.isFinite(v)) {
    // Accept either 0..1 or 0..100; if > 1, treat as percent.
    const n = v > 1 ? v / 100 : v;
    return n >= 0 && n <= 1 ? n : null;
  }
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (trimmed.length === 0) return null;
    const pctMatch = trimmed.match(/^([0-9]+(?:\.[0-9]+)?)\s*%$/);
    if (pctMatch) {
      const n = Number(pctMatch[1]) / 100;
      return n >= 0 && n <= 1 ? n : null;
    }
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      const n = num > 1 ? num / 100 : num;
      return n >= 0 && n <= 1 ? n : null;
    }
  }
  return null;
}

const rubricCriterionSchema = z
  .object({
    criterion: z.string().min(1),
    weight: z
      .unknown()
      .transform((v) => coerceWeightFraction(v))
      .nullable()
      .catch(null),
    description: z.string().nullable().catch(null),
    maxPoints: z.coerce.number().int().nullable().catch(null),
  })
  .passthrough();

const keyDateSchema = z.object({
  type: z.enum(KEY_DATE_TYPE_VALUES).catch("OTHER"),
  title: z.string().min(1),
  description: z.string().nullable().catch(null),
  date: z.string().min(1),
  endDate: z.string().nullable().catch(null),
  // Graded-deliverable extensions. All optional — LLM is explicitly told to
  // emit null when the syllabus doesn't state the field.
  gradeWeight: z
    .unknown()
    .transform((v) => coerceWeightFraction(v))
    .nullable()
    .catch(null),
  weightDisplay: z.string().nullable().catch(null),
  specText: z.string().nullable().catch(null),
  rubricCriteria: z.array(rubricCriterionSchema).nullable().catch(null),
  skills: z.array(z.string()).default([]),
  partnerMode: z
    .enum(["individual", "pair", "group", "team"] as const)
    .nullable()
    .catch(null),
  estimatedHours: z.coerce.number().int().nullable().catch(null),
  // Phase A: explicit coverage (which weeks this deliverable tests).
  coverage: z.array(z.coerce.number().int().min(1)).nullable().catch(null),
});

const gradeCategorySchema = z.object({
  category: z.string().min(1),
  weight: z
    .unknown()
    .transform((v) => coerceWeightFraction(v))
    .pipe(z.number().min(0).max(1)),
  notes: z.string().nullable().catch(null),
});

const officeHoursSchema = z.object({
  person: z.string().min(1),
  time: z.string().min(1),
  location: z.string().min(1),
});

const gradingPolicySchema = z.object({
  latePolicy: z.string().nullable().catch(null),
  regradePolicy: z.string().nullable().catch(null),
  curveMode: z
    .enum(["curved", "absolute", "unknown"] as const)
    .catch("unknown"),
});

const parsedSyllabusSchema = z.object({
  termStartDate: z.string().nullable().catch(null),
  termEndDate: z.string().nullable().catch(null),
  title: z.string().nullable().catch(null),
  weeks: z.array(weekSchema).default([]),
  keyDates: z.array(keyDateSchema).default([]),
  gradeBreakdown: z.array(gradeCategorySchema).nullable().catch(null),
  officeHours: z.array(officeHoursSchema).default([]),
  gradingPolicy: gradingPolicySchema.nullable().catch(null),
  confidence: z.coerce.number().min(0).max(1).catch(0.5),
  warnings: z.array(z.string()).default([]),
});

/** Shape of the enrichment LLM call output (weeks-only). Shares the full
 *  weekSchema so the merge logic doesn't drift from the primary shape. */
const sparseWeeksResponseSchema = z.object({
  weeks: z.array(weekSchema).default([]),
});

/** Shape of the enrichment LLM call output (keydates-only). Title is used
 *  to match back to the original parse. */
const sparseKeyDatesResponseSchema = z.object({
  keyDates: z
    .array(
      z.object({
        title: z.string().min(1),
        specText: z.string().nullable().catch(null),
        rubricCriteria: z.array(rubricCriterionSchema).nullable().catch(null),
        coverage: z.array(z.coerce.number().int().min(1)).nullable().catch(null),
        skills: z.array(z.string()).default([]),
      })
    )
    .default([]),
});

export interface ParseSyllabusArgs {
  rawText: string;
  hints?: SyllabusPromptHints;
  provider?: AIProvider;
  signal?: AbortSignal;
}

export interface ParseSyllabusResult {
  parsed: ParsedSyllabus;
  normalizationWarnings: SyllabusMaterializationWarning[];
  modelUsed: string;
  durationMs: number;
  /** Phase A: quality report computed after normalization. `enrichmentUsed`
   *  tells the materializer whether to flag NEEDS_REVIEW regardless of
   *  coverage (we always want the prof to eyeball an enriched parse). */
  quality: ParseQualityReport;
  enrichmentUsed: boolean;
}

export class SyllabusParseError extends Error {
  readonly code: "llm_threw" | "llm_null" | "json_parse" | "schema_invalid";
  constructor(code: ParseError, message: string) {
    super(message);
    this.code = code;
    this.name = "SyllabusParseError";
  }
}
type ParseError = "llm_threw" | "llm_null" | "json_parse" | "schema_invalid";

const MAX_INPUT_CHARS = 60_000; // ~15k tokens of raw syllabus — generous

/** Parse a syllabus from raw text via the generation LLM + normalize the
 *  result. Throws SyllabusParseError on unrecoverable failures (caller
 *  should persist parseStatus=FAILED and surface the message). */
export async function parseSyllabusFromText(
  args: ParseSyllabusArgs
): Promise<ParseSyllabusResult> {
  const { hints, signal } = args;
  const rawText = (args.rawText ?? "").slice(0, MAX_INPUT_CHARS).trim();
  if (rawText.length === 0) {
    throw new SyllabusParseError("schema_invalid", "Syllabus source text was empty.");
  }
  const cfg = args.provider
    ? { provider: args.provider, model: "custom", providerKey: "custom" as const }
    : getGenerationAIProvider();

  const systemPrompt = buildSyllabusSystemPrompt();
  const userPrompt = buildSyllabusUserPrompt({ rawText, hints });

  const start = Date.now();
  const attempt = async (stricter: boolean): Promise<string | null> => {
    const messages = [
      { role: "system" as const, content: systemPrompt },
      ...(stricter
        ? [
            {
              role: "system" as const,
              content:
                "Your previous response was not valid JSON matching the schema. Return ONLY the JSON object described above — no prose, no code fences, no commentary.",
            },
          ]
        : []),
      { role: "user" as const, content: userPrompt },
    ];
    if (signal?.aborted) throw new SyllabusParseError("llm_threw", "aborted");
    return cfg.provider.generateText({
      messages,
      // Budget: ~16k tokens output ceiling. Full 15-week syllabi with rich
      // per-lesson topics/concepts/objectives typically clock in at 5–8k
      // output tokens; the previous 4500 cap was truncating JSON on longer
      // syllabi and throwing the parser into its retry path. Raised to
      // 16000 so normal-size syllabi never hit the ceiling.
      maxTokens: 16_000,
      temperature: 0.2,
      json: true,
    });
  };

  let raw: string | null = null;
  try {
    raw = await attempt(false);
    if (!raw) raw = await attempt(true);
  } catch (err) {
    throw new SyllabusParseError(
      "llm_threw",
      err instanceof Error ? err.message : String(err)
    );
  }

  if (!raw) throw new SyllabusParseError("llm_null", "LLM returned no content");

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(raw);
  } catch {
    // One retry with a stricter nudge.
    try {
      const retry = await attempt(true);
      if (!retry) throw new SyllabusParseError("llm_null", "LLM returned no content on retry");
      rawJson = JSON.parse(retry);
    } catch (err) {
      throw new SyllabusParseError(
        "json_parse",
        `could not parse LLM JSON: ${err instanceof Error ? err.message : "unknown"}`
      );
    }
  }

  const validation = parsedSyllabusSchema.safeParse(rawJson);
  if (!validation.success) {
    logger.warn("syllabus-parser: schema validation failed", {
      issues: validation.error.issues.slice(0, 5).map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    });
    throw new SyllabusParseError(
      "schema_invalid",
      `LLM output failed schema validation: ${validation.error.issues[0]?.message ?? "unknown"}`
    );
  }

  const parsed = validation.data as ParsedSyllabus;
  const normalizationWarnings = normalizeInPlace(parsed);

  // Phase A: compute quality report. If coverage is below the enrichment
  // threshold, try ONE focused second-pass call per deficient area (weeks
  // and/or deliverables). This is capped at 2 extra LLM calls total per
  // parse — cheaper than chunking, much better than sparse accept.
  let enrichmentUsed = false;
  let quality = validateParseQuality(parsed);

  if (quality.coverageRatio < ENRICHMENT_THRESHOLD) {
    const enriched = await enrichSparseAreas({
      parsed,
      quality,
      rawText,
      hints,
      cfg,
      signal,
    });
    if (enriched.enrichedWeeks > 0 || enriched.enrichedDeliverables > 0) {
      enrichmentUsed = true;
      // Re-normalize after merging enrichment results (may have shifted
      // date ranges).
      normalizationWarnings.push(...normalizeInPlace(parsed));
      quality = validateParseQuality(parsed);
    }
  }

  return {
    parsed,
    normalizationWarnings,
    modelUsed: cfg.model,
    durationMs: Date.now() - start,
    quality,
    enrichmentUsed,
  };
}

// ── Phase A quality validation + enrichment ───────────────────────────────

/** Coverage ratio below which we attempt one second-pass enrichment call
 *  per deficient area. Chosen so an ok-but-sparse parse gets a second shot
 *  without wasting tokens on already-dense parses. */
const ENRICHMENT_THRESHOLD = 0.6;

/** Coverage ratio threshold the materializer uses to set parseStatus:
 *  above = READY, below (even after enrichment) = NEEDS_REVIEW. */
export const PARSE_READY_THRESHOLD = 0.75;

/** Compute a per-parse quality report. Pure function — no IO. Caller
 *  uses the returned coverageRatio to decide whether to enrich. */
export function validateParseQuality(parsed: ParsedSyllabus): ParseQualityReport {
  const totalWeeks = parsed.weeks.length;
  const weeksWithDates = parsed.weeks.filter((w) => Boolean(w.startDate) && Boolean(w.endDate)).length;

  const allLessons = parsed.weeks.flatMap((w) => w.lessons);
  const totalLessons = allLessons.length;
  // A lesson has "signal" if it has ≥1 of: topics, concepts, objectives,
  // readings, learningOutcomes. Breaks/holidays/review sessions are
  // exempt — they legitimately have no metadata.
  const EXEMPT_KINDS = new Set(["HOLIDAY", "BREAK", "REVIEW", "EXAM"]);
  const lessonsWithSignal = allLessons.filter(
    (l) =>
      EXEMPT_KINDS.has(l.kind) ||
      l.topics.length > 0 ||
      l.concepts.length > 0 ||
      l.objectives.length > 0 ||
      l.readings.length > 0 ||
      l.learningOutcomes.length > 0
  ).length;

  const gradedTypes = new Set(["EXAM", "MIDTERM", "FINAL", "PROJECT_DUE", "ASSIGNMENT_DUE"]);
  const gradedKeyDates = parsed.keyDates.filter((k) => gradedTypes.has(k.type));
  const totalGradedDeliverables = gradedKeyDates.length;
  const gradedDeliverablesWithSpec = gradedKeyDates.filter(
    (k) =>
      Boolean(k.specText) ||
      (k.rubricCriteria && k.rubricCriteria.length > 0) ||
      (k.coverage && k.coverage.length > 0)
  ).length;

  // Weighted ratio: weeks-with-dates is highest-weight because it's the
  // most consequential for UI correctness (the Jan 22 clone bug). Lesson
  // signal and deliverable spec density round it out.
  const weekScore = totalWeeks > 0 ? weeksWithDates / totalWeeks : 1;
  const lessonScore = totalLessons > 0 ? lessonsWithSignal / totalLessons : 1;
  const deliverableScore =
    totalGradedDeliverables > 0
      ? gradedDeliverablesWithSpec / totalGradedDeliverables
      : 1;
  const coverageRatio = weekScore * 0.4 + lessonScore * 0.4 + deliverableScore * 0.2;

  const sparseWeekNumbers = parsed.weeks
    .filter((w) => !w.startDate || !w.endDate || (!w.isBreak && w.lessons.length === 0))
    .map((w) => w.weekNumber);

  const sparseGradedDeliverableTitles = gradedKeyDates
    .filter(
      (k) =>
        !k.specText &&
        !(k.rubricCriteria && k.rubricCriteria.length > 0) &&
        !(k.coverage && k.coverage.length > 0)
    )
    .map((k) => k.title);

  return {
    coverageRatio,
    sparseWeekNumbers,
    sparseGradedDeliverableTitles,
    breakdown: {
      weeksWithDates,
      totalWeeks,
      lessonsWithSignal,
      totalLessons,
      gradedDeliverablesWithSpec,
      totalGradedDeliverables,
    },
  };
}

interface EnrichResult {
  enrichedWeeks: number;
  enrichedDeliverables: number;
}

interface EnrichArgs {
  parsed: ParsedSyllabus;
  quality: ParseQualityReport;
  rawText: string;
  hints?: SyllabusPromptHints;
  cfg: { provider: AIProvider; model: string };
  signal?: AbortSignal;
}

/** Phase A second-pass enrichment. Fires up to 2 focused LLM calls — one
 *  for sparse weeks, one for sparse graded deliverables — and merges the
 *  returned data into `parsed` by reference. Callers should re-run
 *  normalizeInPlace + validateParseQuality after this returns.
 *
 *  Important: these calls NEVER add new weeks or new keyDates — they only
 *  fill in missing fields on existing ones. Prevents the second pass from
 *  hallucinating extra weeks. */
async function enrichSparseAreas(args: EnrichArgs): Promise<EnrichResult> {
  const { parsed, quality, rawText, hints, cfg, signal } = args;
  let enrichedWeeks = 0;
  let enrichedDeliverables = 0;

  if (quality.sparseWeekNumbers.length > 0) {
    try {
      const prompt = buildSparseWeeksEnrichmentPrompt({
        rawText,
        hints,
        sparseWeekNumbers: quality.sparseWeekNumbers,
      });
      if (signal?.aborted) throw new SyllabusParseError("llm_threw", "aborted");
      const raw = await cfg.provider.generateText({
        messages: [
          {
            role: "system" as const,
            content:
              "You are MasterAlp, filling in sparse areas of a previously-parsed syllabus. Return ONLY valid JSON matching the schema in the user message. Start with '{'.",
          },
          { role: "user" as const, content: prompt },
        ],
        maxTokens: 8_000,
        temperature: 0.2,
        json: true,
      });
      if (raw) {
        const parsedJson = safeJsonParse(raw);
        if (parsedJson) {
          const v = sparseWeeksResponseSchema.safeParse(parsedJson);
          if (v.success) {
            enrichedWeeks = mergeSparseWeeks(parsed.weeks, v.data.weeks);
          } else {
            logger.warn("syllabus-parser: sparse-weeks enrichment failed schema validation", {
              issues: v.error.issues.slice(0, 3).map((i) => i.message),
            });
          }
        }
      }
    } catch (err) {
      logger.warn("syllabus-parser: sparse-weeks enrichment threw, continuing", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  if (quality.sparseGradedDeliverableTitles.length > 0) {
    try {
      const prompt = buildSparseDeliverablesEnrichmentPrompt({
        rawText,
        sparseKeyDateTitles: quality.sparseGradedDeliverableTitles,
      });
      if (signal?.aborted) throw new SyllabusParseError("llm_threw", "aborted");
      const raw = await cfg.provider.generateText({
        messages: [
          {
            role: "system" as const,
            content:
              "You are MasterAlp, filling in graded-deliverable details on a previously-parsed syllabus. Return ONLY valid JSON matching the schema in the user message. Start with '{'.",
          },
          { role: "user" as const, content: prompt },
        ],
        maxTokens: 6_000,
        temperature: 0.2,
        json: true,
      });
      if (raw) {
        const parsedJson = safeJsonParse(raw);
        if (parsedJson) {
          const v = sparseKeyDatesResponseSchema.safeParse(parsedJson);
          if (v.success) {
            enrichedDeliverables = mergeSparseKeyDates(parsed.keyDates, v.data.keyDates);
          } else {
            logger.warn("syllabus-parser: sparse-deliverables enrichment failed schema validation", {
              issues: v.error.issues.slice(0, 3).map((i) => i.message),
            });
          }
        }
      }
    } catch (err) {
      logger.warn("syllabus-parser: sparse-deliverables enrichment threw, continuing", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  logger.info("syllabus-parser: enrichment complete", {
    enrichedWeeks,
    enrichedDeliverables,
    originalCoverageRatio: quality.coverageRatio,
  });

  return { enrichedWeeks, enrichedDeliverables };
}

/** Merge enrichment-pass weeks into the primary parse. Matching by
 *  weekNumber. Never adds a new week (only updates fields on existing
 *  weeks). Returns count of weeks that got >=1 field filled. */
function mergeSparseWeeks(
  primary: ParsedWeek[],
  enriched: ParsedWeek[]
): number {
  let count = 0;
  const primaryByNumber = new Map(primary.map((w) => [w.weekNumber, w]));
  for (const eW of enriched) {
    const target = primaryByNumber.get(eW.weekNumber);
    if (!target) continue; // refuse to hallucinate new weeks
    let touched = false;
    if (!target.startDate && eW.startDate) {
      target.startDate = eW.startDate;
      touched = true;
    }
    if (!target.endDate && eW.endDate) {
      target.endDate = eW.endDate;
      touched = true;
    }
    if (!target.title && eW.title) {
      target.title = eW.title;
      touched = true;
    }
    if (!target.theme && eW.theme) {
      target.theme = eW.theme;
      touched = true;
    }
    if (target.textbookChapters.length === 0 && eW.textbookChapters.length > 0) {
      target.textbookChapters = eW.textbookChapters;
      touched = true;
    }
    if (target.estimatedStudentHours == null && eW.estimatedStudentHours != null) {
      target.estimatedStudentHours = eW.estimatedStudentHours;
      touched = true;
    }
    // Lessons: only ADD lessons if the week had zero; if it had some, we
    // trust the original parse rather than risk duplicates.
    if (target.lessons.length === 0 && eW.lessons.length > 0) {
      target.lessons = eW.lessons;
      touched = true;
    }
    if (touched) count += 1;
  }
  return count;
}

/** Merge enrichment-pass keyDates into the primary parse. Matches by
 *  title (case-insensitive). Only fills missing fields. */
function mergeSparseKeyDates(
  primary: ParsedKeyDate[],
  enriched: Array<{
    title: string;
    specText: string | null;
    rubricCriteria: ParsedKeyDate["rubricCriteria"];
    coverage: number[] | null;
    skills: string[];
  }>
): number {
  let count = 0;
  const primaryByTitle = new Map(
    primary.map((k) => [k.title.trim().toLowerCase(), k])
  );
  for (const eK of enriched) {
    const target = primaryByTitle.get(eK.title.trim().toLowerCase());
    if (!target) continue;
    let touched = false;
    if (!target.specText && eK.specText) {
      target.specText = eK.specText;
      touched = true;
    }
    if (
      (!target.rubricCriteria || target.rubricCriteria.length === 0) &&
      eK.rubricCriteria &&
      eK.rubricCriteria.length > 0
    ) {
      target.rubricCriteria = eK.rubricCriteria;
      touched = true;
    }
    if ((!target.coverage || target.coverage.length === 0) && eK.coverage && eK.coverage.length > 0) {
      target.coverage = eK.coverage;
      touched = true;
    }
    if (target.skills.length === 0 && eK.skills.length > 0) {
      target.skills = eK.skills;
      touched = true;
    }
    if (touched) count += 1;
  }
  return count;
}

function safeJsonParse(raw: string): unknown | null {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// ── Normalization ──────────────────────────────────────────────────────────

/** Mutates `parsed` to fix common LLM drift: swaps end<start dates, sorts
 *  weeks by weekNumber, clamps overlapping week boundaries, and records
 *  warnings the UI can surface. */
export function normalizeInPlace(parsed: ParsedSyllabus): SyllabusMaterializationWarning[] {
  const warnings: SyllabusMaterializationWarning[] = [];

  if (parsed.weeks.length === 0) {
    warnings.push({
      code: "empty_weeks",
      message:
        "Parser did not find any weeks. The syllabus may be unstructured; review the raw text and edit manually.",
    });
    // Normalize keyDates only and bail.
    parsed.keyDates = normalizeKeyDates(parsed.keyDates);
    return warnings;
  }

  // Sort weeks by weekNumber (stable, 1-indexed).
  parsed.weeks.sort((a, b) => a.weekNumber - b.weekNumber);

  // Fix swapped startDate/endDate per week.
  for (const w of parsed.weeks) {
    if (w.startDate && w.endDate) {
      const s = new Date(w.startDate).getTime();
      const e = new Date(w.endDate).getTime();
      if (Number.isFinite(s) && Number.isFinite(e) && e < s) {
        const tmp = w.startDate;
        w.startDate = w.endDate;
        w.endDate = tmp;
        warnings.push({
          code: "week_dates_swapped",
          message: `Week ${w.weekNumber} had startDate after endDate; swapped.`,
        });
      }
    }
  }

  // Clamp overlapping week boundaries: if week N endDate > week N+1 startDate,
  // trim week N to one day before the next.
  for (let i = 0; i < parsed.weeks.length - 1; i++) {
    const cur = parsed.weeks[i];
    const next = parsed.weeks[i + 1];
    if (cur.endDate && next.startDate) {
      const curEnd = new Date(cur.endDate).getTime();
      const nextStart = new Date(next.startDate).getTime();
      if (Number.isFinite(curEnd) && Number.isFinite(nextStart) && curEnd >= nextStart) {
        const trimmed = new Date(nextStart - 86400_000); // minus one day
        cur.endDate = trimmed.toISOString();
        warnings.push({
          code: "weeks_overlapping",
          message: `Week ${cur.weekNumber} overlapped week ${next.weekNumber}; endDate trimmed.`,
        });
      }
    }
  }

  // Sort lessons within each week by lessonNumber, and flag lessons whose
  // scheduledAt falls outside their week's boundaries.
  for (const w of parsed.weeks) {
    w.lessons.sort((a, b) => a.lessonNumber - b.lessonNumber);
    if (!w.startDate || !w.endDate) continue;
    const ws = new Date(w.startDate).getTime();
    const we = new Date(w.endDate).getTime();
    if (!Number.isFinite(ws) || !Number.isFinite(we)) continue;
    for (const l of w.lessons) {
      if (!l.scheduledAt) continue;
      const t = new Date(l.scheduledAt).getTime();
      if (!Number.isFinite(t)) continue;
      if (t < ws - 86400_000 || t > we + 86400_000) {
        warnings.push({
          code: "lesson_outside_week",
          message: `Week ${w.weekNumber} lesson "${l.title}" has a scheduledAt outside the week range.`,
        });
      }
    }
  }

  parsed.keyDates = normalizeKeyDates(parsed.keyDates);
  return warnings;
}

function normalizeKeyDates(keyDates: ParsedKeyDate[]): ParsedKeyDate[] {
  return keyDates
    .filter((kd) => kd.title && kd.date)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

// ── Hints helper ───────────────────────────────────────────────────────────

/** Build `SyllabusPromptHints` from course context. The parser consumes
 *  this verbatim; separated so test fixtures can build hints without a DB. */
export function buildHints(input: {
  courseTitle?: string;
  courseCode?: string;
  term?: string;
  termStartDate?: Date;
  termEndDate?: Date;
  expectedWeeks?: number;
  existingTopics?: string[];
  existingConcepts?: string[];
  existingObjectives?: string[];
}): SyllabusPromptHints {
  return {
    courseTitle: input.courseTitle,
    courseCode: input.courseCode,
    term: input.term,
    termStartDate: input.termStartDate?.toISOString().slice(0, 10),
    termEndDate: input.termEndDate?.toISOString().slice(0, 10),
    expectedWeeks: input.expectedWeeks,
    existingTopics: input.existingTopics,
    existingConcepts: input.existingConcepts,
    existingObjectives: input.existingObjectives,
  };
}

// Re-export types for convenience.
export type { ParsedSyllabus, ParsedWeek, ParsedLesson, ParsedKeyDate };
