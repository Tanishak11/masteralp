import { db } from "@/lib/db";
import type { ErrorType } from "@/generated/prisma/enums";

/**
 * Per-error practice targeting (#3).
 *
 * Once practice responses carry an `errorType` label (populated by the
 * heuristic classifier or, eventually, an AI labeller), we can serve
 * targeted next-question recommendations:
 *
 *   "You've made 4 PROCEDURAL errors on Limits in the last week — here's
 *    a question that walks through the procedure step by step."
 *
 * This module exposes the queries and selection logic. Question generation
 * itself stays in the AI provider; this module tells the generator WHAT
 * kind of question to produce by surfacing the dominant error pattern.
 */

export interface ErrorPatternSummary {
  topicName: string;
  errorType: ErrorType;
  errorTag: string | null;
  /** How many times this exact pattern has occurred in the lookback window */
  count: number;
  /** Most recent occurrence timestamp */
  mostRecentAt: Date;
  /** Sample tag/explanation, useful for telling the LLM what to focus on */
  sampleTag: string | null;
}

/**
 * Find the dominant error patterns for a student in a specific course.
 * Returns up to `limit` patterns, sorted by frequency × recency.
 *
 * Default lookback is 30 days — old patterns drop off naturally.
 */
export async function getDominantErrorPatterns(
  studentId: string,
  courseId: string,
  options: { limit?: number; lookbackDays?: number } = {},
): Promise<ErrorPatternSummary[]> {
  const limit = options.limit ?? 5;
  const lookbackDays = options.lookbackDays ?? 30;
  const cutoff = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000);

  const responses = await db.practiceResponse.findMany({
    where: {
      studentId,
      courseId,
      isCorrect: false,
      errorType: { not: null },
      createdAt: { gte: cutoff },
    },
    select: {
      topicName: true,
      errorType: true,
      errorTag: true,
      createdAt: true,
    },
  });

  if (responses.length === 0) return [];

  // Group by (topicName + errorType)
  const buckets = new Map<string, ErrorPatternSummary>();
  for (const r of responses) {
    if (!r.errorType) continue;
    const topic = r.topicName ?? "General";
    const key = `${topic}::${r.errorType}`;

    const existing = buckets.get(key);
    if (existing) {
      existing.count++;
      if (r.createdAt > existing.mostRecentAt) {
        existing.mostRecentAt = r.createdAt;
        if (r.errorTag) existing.sampleTag = r.errorTag;
      }
    } else {
      buckets.set(key, {
        topicName: topic,
        errorType: r.errorType,
        errorTag: r.errorTag,
        count: 1,
        mostRecentAt: r.createdAt,
        sampleTag: r.errorTag,
      });
    }
  }

  // Score = count weighted by recency (recent errors weigh more)
  const now = Date.now();
  const ranked = Array.from(buckets.values()).map((p) => {
    const ageDays =
      (now - p.mostRecentAt.getTime()) / (1000 * 60 * 60 * 24);
    const recencyWeight = Math.max(0.4, 1 - ageDays / lookbackDays);
    const score = p.count * recencyWeight;
    return { pattern: p, score };
  });

  ranked.sort((a, b) => b.score - a.score);
  return ranked.slice(0, limit).map((r) => r.pattern);
}

/**
 * For a given error pattern, build a short coaching message that explains
 * the type of question the student should practise next. Used as input to
 * AI question generation prompts and as UI copy in the practice lab.
 */
export function describeErrorPattern(p: ErrorPatternSummary): {
  headline: string;
  practiceFocus: string;
} {
  const topic = p.topicName;
  switch (p.errorType) {
    case "CONCEPTUAL":
      return {
        headline: `You keep missing the underlying concept on ${topic}`,
        practiceFocus: `Practice questions that test the WHY of ${topic}, not the HOW. Aim for explanation-first.`,
      };
    case "PROCEDURAL":
      return {
        headline: `You know ${topic} but apply the steps wrong`,
        practiceFocus: `Practice step-by-step procedural questions on ${topic}. Walk through each step explicitly.`,
      };
    case "COMPUTATIONAL":
      return {
        headline: `Arithmetic / algebra slips on ${topic}`,
        practiceFocus: `Practice problems that emphasise careful calculation on ${topic}. Slow down each step.`,
      };
    case "CARELESS":
      return {
        headline: `Confidence + slips on ${topic}`,
        practiceFocus: `Practice without rushing — read each ${topic} question fully before answering.`,
      };
    case "TERMINOLOGY":
      return {
        headline: `Mixing up terms in ${topic}`,
        practiceFocus: `Practice vocabulary-style ${topic} questions and definitions.`,
      };
    case "PREREQUISITE":
      return {
        headline: `Missing foundations under ${topic}`,
        practiceFocus: `Practice the prerequisite concepts that ${topic} builds on. Start at the easier level.`,
      };
    case "UNCATEGORISED":
    default:
      return {
        headline: `Recurring miss on ${topic}`,
        practiceFocus: `Practice on ${topic} — MasterAlp will refine this as more data comes in.`,
      };
  }
}
