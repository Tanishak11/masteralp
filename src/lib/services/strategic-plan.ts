import crypto from "node:crypto";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "@/lib/agents/council/dispatch";
import {
  strategistAgent,
  strategistOutputSchema,
  type StrategistOutput,
} from "@/lib/agents/definitions/council";
import {
  verifyStrategistPlan,
  runVerifyLoop,
} from "@/lib/agents/council/verify";
import { trackVerifierFlagged } from "./events";

/**
 * Strategic Plan service — Phase 5.
 *
 * Wraps the Strategist council agent with a read-through cache backed by
 * the `strategic_plans` table. The Path tab calls `getStrategicPlan` on
 * server render; a nightly cron + the syllabus-update path call
 * `refreshStrategicPlan` to keep it warm.
 *
 * The plan is week-anchored — one row per (student, course, weekStart).
 * `weekStart` is the most-recent Monday at 00:00 in the student's
 * timezone (we use UTC for simplicity until we add a per-user tz).
 *
 * Failure mode: when the Strategist fails or no syllabus dates exist,
 * we surface a `StrategicPlanResult.empty` so the UI renders a tasteful
 * blank state instead of breaking the page.
 */

export type StrategicPlanResult = {
  payload: StrategistOutput;
  weekStart: string;
  generatedAt: string;
  source: "cached" | "fresh" | "empty";
};

const SOFT_TTL_MS = 24 * 60 * 60 * 1000; // 24h — anchor is weekly anyway.

/**
 * Compute the Monday-anchor for a given timestamp in UTC. Returns a Date
 * pinned to 00:00:00.000Z of that Monday.
 */
export function weekStartFor(date: Date): Date {
  const d = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  // ISO weekday: 1 = Monday, 7 = Sunday. JS getUTCDay: 0 = Sunday.
  const dow = d.getUTCDay();
  const daysSinceMonday = dow === 0 ? 6 : dow - 1;
  d.setUTCDate(d.getUTCDate() - daysSinceMonday);
  return d;
}

/**
 * Read the latest cached plan for a (student, course). Returns null
 * when no plan exists yet — caller decides whether to refresh.
 */
export async function readCachedStrategicPlan(args: {
  studentId: string;
  courseId: string;
}): Promise<StrategicPlanResult | null> {
  const row = await db.strategicPlan.findFirst({
    where: { studentId: args.studentId, courseId: args.courseId },
    orderBy: { generatedAt: "desc" },
  });
  if (!row) return null;
  const parsed = strategistOutputSchema.safeParse(row.payload);
  if (!parsed.success) {
    logger.warn("strategic_plans row failed schema validation", {
      studentId: args.studentId,
      courseId: args.courseId,
      err: parsed.error.message.slice(0, 200),
    });
    return null;
  }
  return {
    payload: parsed.data,
    weekStart: row.weekStart.toISOString(),
    generatedAt: row.generatedAt.toISOString(),
    source: "cached",
  };
}

/**
 * Read or refresh on demand. If the latest row is older than the soft
 * TTL or missing entirely, generate a fresh plan via the Strategist.
 */
export async function getStrategicPlan(args: {
  studentId: string;
  courseId: string;
  universityId?: string | null;
  force?: boolean;
}): Promise<StrategicPlanResult> {
  if (!args.force) {
    const cached = await readCachedStrategicPlan(args);
    if (
      cached &&
      Date.now() - new Date(cached.generatedAt).getTime() < SOFT_TTL_MS
    ) {
      return cached;
    }
  }
  return refreshStrategicPlan(args);
}

/**
 * Generate a fresh plan via the Strategist agent. Persists to
 * strategic_plans (upsert on (studentId, courseId, weekStart)).
 *
 * Returns an `empty` result when the Strategist throws or returns an
 * unparseable output — never breaks the caller.
 */
export async function refreshStrategicPlan(args: {
  studentId: string;
  courseId: string;
  universityId?: string | null;
}): Promise<StrategicPlanResult> {
  const today = new Date();
  const weekStart = weekStartFor(today);
  const todayIso = today.toISOString().slice(0, 10);
  const ctx = {
    studentId: args.studentId,
    courseId: args.courseId,
    universityId: args.universityId ?? null,
  };

  // Pull syllabus exam horizon for the input. Tolerant of "no syllabus
  // yet" — the Strategist's schema lets examHorizon default to [].
  const examHorizon = await loadExamHorizon(args.courseId, today);
  const horizonHash = hashExamHorizon(examHorizon);

  const generate = async (
    feedbackIssues?: { type: string; severity: string; evidence: string }[],
  ): Promise<StrategistOutput> => {
    const baseInput = {
      studentId: args.studentId,
      courseId: args.courseId,
      today: todayIso,
      examHorizon,
    };
    // On retry the Strategist sees the disagreement as a synthetic prefix
    // line on its `today` slot — the Strategist input schema doesn't carry
    // a feedback field today, but JSON-stringified examHorizon-context is
    // sufficient signal at the prompt level for the agent to address.
    const inputWithFeedback = feedbackIssues?.length
      ? {
          ...baseInput,
          today: `${todayIso} (verifier feedback: ${feedbackIssues
            .map((i) => `${i.type}:${i.severity} — ${i.evidence}`)
            .join(" | ")
            .slice(0, 1200)})`,
        }
      : baseInput;
    const result = await councilCall({
      agent: strategistAgent,
      ctx,
      input: inputWithFeedback,
    });
    return result.output;
  };

  let plan: StrategistOutput;
  try {
    plan = await generate();
  } catch (err) {
    logger.warn("Strategist call failed; persisting empty plan", {
      studentId: args.studentId,
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return emptyResult(weekStart);
  }

  // Phase 26 — Verifier trigger. Run only on first-plan-ever or when the
  // syllabus horizon changed since the prior plan. Cost-controlled — most
  // refreshes skip Verifier entirely.
  let humanReviewRequired = false;
  if (
    await shouldVerifyStrategistPlan({
      studentId: args.studentId,
      courseId: args.courseId,
      currentHorizonHash: horizonHash,
    })
  ) {
    try {
      const loopResult = await runVerifyLoop({
        verify: () =>
          verifyStrategistPlan({
            ctx,
            studentId: args.studentId,
            courseId: args.courseId,
            today: todayIso,
            plan,
            examHorizon,
          }),
        regenerate: async (feedback) => {
          plan = await generate(feedback.issues);
        },
        maxRetries: 2,
      });
      humanReviewRequired = loopResult.humanReviewRequired;
      if (humanReviewRequired && loopResult.lastVerdict) {
        trackVerifierFlagged({
          userId: args.studentId,
          courseId: args.courseId,
          targetType: "StrategicPlan",
          reason: loopResult.lastVerdict.summary,
          confidence: loopResult.lastVerdict.confidence,
        });
      }
    } catch (err) {
      // Verifier failure must not block plan persistence — log and continue.
      logger.warn("Strategist Verifier loop failed; persisting plan unflagged", {
        studentId: args.studentId,
        courseId: args.courseId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  try {
    await db.strategicPlan.upsert({
      where: {
        studentId_courseId_weekStart: {
          studentId: args.studentId,
          courseId: args.courseId,
          weekStart,
        },
      },
      create: {
        studentId: args.studentId,
        courseId: args.courseId,
        weekStart,
        payload: plan as unknown as object,
        version: 1,
        humanReviewRequired,
        examHorizonHash: horizonHash,
      },
      update: {
        payload: plan as unknown as object,
        version: { increment: 1 },
        generatedAt: new Date(),
        humanReviewRequired,
        examHorizonHash: horizonHash,
      },
    });
  } catch (err) {
    logger.warn("strategic_plans upsert failed (returning fresh anyway)", {
      studentId: args.studentId,
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return {
    payload: plan,
    weekStart: weekStart.toISOString(),
    generatedAt: new Date().toISOString(),
    source: "fresh",
  };
}

/**
 * Phase 26 — decide whether to invoke the Verifier on this plan refresh.
 *
 * Returns true when:
 *   - No prior `StrategicPlan` row exists for (studentId, courseId), OR
 *   - The most recent prior plan was generated against a different
 *     examHorizon (hash mismatch).
 *
 * Cost-controlled: most weekly refreshes against a stable syllabus skip
 * the Verifier entirely.
 */
async function shouldVerifyStrategistPlan(args: {
  studentId: string;
  courseId: string;
  currentHorizonHash: string;
}): Promise<boolean> {
  try {
    const prior = await db.strategicPlan.findFirst({
      where: { studentId: args.studentId, courseId: args.courseId },
      orderBy: { generatedAt: "desc" },
      select: { examHorizonHash: true },
    });
    if (!prior) return true;
    return prior.examHorizonHash !== args.currentHorizonHash;
  } catch (err) {
    logger.warn("shouldVerifyStrategistPlan lookup failed; defaulting to skip", {
      studentId: args.studentId,
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/**
 * Deterministic hash of the examHorizon. Stable across orderings of the
 * input array so a re-fetch that returns the same horizon (in the same
 * sort order, which `loadExamHorizon` enforces) produces the same hash.
 */
function hashExamHorizon(
  horizon: Array<{ examName: string; dueDate: string; weightPct: number }>,
): string {
  const canonical = horizon
    .map((e) => `${e.examName}|${e.dueDate}|${e.weightPct}`)
    .join(";");
  return crypto.createHash("sha1").update(canonical).digest("hex");
}

export type ExamHorizonEntry = {
  examName: string;
  dueDate: string;
  weightPct: number;
};

/**
 * Load upcoming exam-grade events for the course. Used as Strategist
 * input. Caps at 20 entries (matches the schema). Empty array when no
 * syllabus exists.
 *
 * V3 — exported so the council session can reuse the same horizon
 * builder when invoking Strategist as a hot-path contributor.
 */
export async function loadExamHorizon(
  courseId: string,
  asOf: Date,
): Promise<ExamHorizonEntry[]> {
  try {
    const rows = await db.syllabusKeyDate.findMany({
      where: {
        syllabus: { courseId },
        type: { in: ["EXAM", "MIDTERM", "FINAL"] },
        date: { gte: asOf },
      },
      orderBy: { date: "asc" },
      take: 20,
      select: { title: true, date: true, gradeWeight: true },
    });
    return rows.map((r) => ({
      examName: r.title,
      dueDate: r.date.toISOString().slice(0, 10),
      // Schema has weight in 0..1; Strategist input expects 0..100.
      weightPct: r.gradeWeight ? Math.round(r.gradeWeight * 100) : 0,
    }));
  } catch (err) {
    logger.warn("loadExamHorizon failed (treating as empty)", {
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}

function emptyResult(weekStart: Date): StrategicPlanResult {
  return {
    payload: { weekPlan: [], milestones: [], riskFlags: [] },
    weekStart: weekStart.toISOString(),
    generatedAt: new Date().toISOString(),
    source: "empty",
  };
}
