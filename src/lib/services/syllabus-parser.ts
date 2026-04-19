import { z } from "zod/v4";
import { logger } from "@/lib/logger";
import {
  getGenerationAIProvider,
  type AIProvider,
} from "@/lib/ai/provider";
import {
  buildSyllabusSystemPrompt,
  buildSyllabusUserPrompt,
  type SyllabusPromptHints,
} from "@/lib/services/prompts/syllabus-prompts";
import type {
  ParsedSyllabus,
  ParsedWeek,
  ParsedLesson,
  ParsedKeyDate,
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
 *  accepting outright garbage. */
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
});

const weekSchema = z.object({
  weekNumber: z.coerce.number().int().min(1),
  startDate: z.string().nullable().catch(null),
  endDate: z.string().nullable().catch(null),
  title: z.string().nullable().catch(null),
  theme: z.string().nullable().catch(null),
  isBreak: z.boolean().catch(false),
  lessons: z.array(lessonSchema).default([]),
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
});

const gradeCategorySchema = z.object({
  category: z.string().min(1),
  weight: z
    .unknown()
    .transform((v) => coerceWeightFraction(v))
    .pipe(z.number().min(0).max(1)),
  notes: z.string().nullable().catch(null),
});

const parsedSyllabusSchema = z.object({
  termStartDate: z.string().nullable().catch(null),
  termEndDate: z.string().nullable().catch(null),
  title: z.string().nullable().catch(null),
  weeks: z.array(weekSchema).default([]),
  keyDates: z.array(keyDateSchema).default([]),
  gradeBreakdown: z.array(gradeCategorySchema).nullable().catch(null),
  confidence: z.coerce.number().min(0).max(1).catch(0.5),
  warnings: z.array(z.string()).default([]),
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

  return {
    parsed,
    normalizationWarnings,
    modelUsed: cfg.model,
    durationMs: Date.now() - start,
  };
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
