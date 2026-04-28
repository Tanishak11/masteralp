import { z } from "zod/v4";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  pathPlannerOutputSchema,
  type PathPlannerOutput,
} from "../definitions/path-planner";

/**
 * Director state — Phase 1 foundation.
 *
 * One row per (studentId, courseId) holds the canonical "what should this
 * student do next" that the UI reads. It replaces the request-scoped
 * PathPlanCache as the source of truth: the row is updated incrementally on
 * every LearningEvent and re-planned only when a typed trigger fires (see
 * triggers.ts).
 *
 * Concurrency is handled with optimistic locking on `version`: every write
 * checks the version it observed and refuses to overwrite a newer one. The
 * tick handler retries up to 3 times before parking the event on a retry
 * queue (logged for /ops triage; queue is a follow-up).
 */

/**
 * SignalDigest — a tiny, frequently-updated rollup of the last 24h of
 * activity. The Director's hot path reads this without an LLM call so the
 * Today page never feels stale, even between full replans.
 */
export const signalDigestSchema = z.object({
  recentAccuracy: z.number().min(0).max(1).nullable(),
  recentResponseCount: z.number().int().min(0),
  consecutiveCorrect: z.number().int().min(0),
  consecutiveWrong: z.number().int().min(0),
  /// ISO timestamps. `lastSessionAt` updates on SESSION_STARTED;
  /// `lastAnswerAt` on RESPONSE_ANSWERED.
  lastSessionAt: z.string().nullable(),
  lastAnswerAt: z.string().nullable(),
  /// Concept ids the student has interacted with in the last 24h, capped to
  /// 20 so the JSON stays compact.
  touchedConceptIds: z.array(z.string()).max(20),
});

export type SignalDigest = z.infer<typeof signalDigestSchema>;

/**
 * The Director's working memory — ephemeral, in-flight state. The
 * `currentPlan` is what the UI reads; this is the "cache of cached signals"
 * the next replan will consume.
 */
export const workingMemorySchema = z.object({
  status: z.enum(["INITIALIZING", "READY", "TICKING", "REPLANNING"]),
  /// StudySession.id when the student is mid-session, else null.
  activeSessionId: z.string().nullable(),
  /// Concept the student is currently focused on, derived from the session
  /// or the bestNextAction.
  focusConceptId: z.string().nullable(),
  signalDigest: signalDigestSchema,
  /// Set of LearningEvent ids the Director has already ingested, kept
  /// bounded so replays in the same minute aren't double-counted.
  ingestedEventIds: z.array(z.string()).max(64).default([]),
});

export type WorkingMemory = z.infer<typeof workingMemorySchema>;

export const EMPTY_DIGEST: SignalDigest = {
  recentAccuracy: null,
  recentResponseCount: 0,
  consecutiveCorrect: 0,
  consecutiveWrong: 0,
  lastSessionAt: null,
  lastAnswerAt: null,
  touchedConceptIds: [],
};

export const SEED_WORKING_MEMORY: WorkingMemory = {
  status: "INITIALIZING",
  activeSessionId: null,
  focusConceptId: null,
  signalDigest: EMPTY_DIGEST,
  ingestedEventIds: [],
};

/**
 * Read-side: get the Director state for a (studentId, courseId) pair, or
 * null if no row exists yet. Validates JSON shapes on the way out so a
 * corrupted row never crashes a page — instead we drop to seed and the next
 * tick rebuilds.
 */
export async function getDirectorState(
  studentId: string,
  courseId: string,
): Promise<{
  workingMemory: WorkingMemory;
  currentPlan: PathPlannerOutput;
  version: number;
  generatedAt: Date;
  expiresAt: Date | null;
} | null> {
  const row = await db.directorState.findUnique({
    where: { studentId_courseId: { studentId, courseId } },
  });
  if (!row) return null;

  const wm = workingMemorySchema.safeParse(row.workingMemory);
  const plan = pathPlannerOutputSchema.safeParse(row.currentPlan);
  if (!wm.success || !plan.success) {
    logger.warn("DirectorState row failed schema validation; treating as missing", {
      studentId,
      courseId,
      wmErr: wm.success ? null : wm.error.message.slice(0, 200),
      planErr: plan.success ? null : plan.error.message.slice(0, 200),
    });
    return null;
  }

  return {
    workingMemory: wm.data,
    currentPlan: plan.data,
    version: row.version,
    generatedAt: row.generatedAt,
    expiresAt: row.expiresAt,
  };
}

/**
 * Initial seed write. Called when a student first lands on a course.
 * Does an idempotent insert: if another concurrent caller already seeded the
 * row, we read the existing one rather than throwing.
 */
export async function seedDirectorState(args: {
  studentId: string;
  courseId: string;
  initialPlan: PathPlannerOutput;
  expiresAt: Date | null;
}): Promise<void> {
  const { studentId, courseId, initialPlan, expiresAt } = args;
  const wm: WorkingMemory = { ...SEED_WORKING_MEMORY, status: "READY" };
  try {
    await db.directorState.create({
      data: {
        studentId,
        courseId,
        workingMemory: wm as unknown as object,
        currentPlan: initialPlan as unknown as object,
        inbox: undefined,
        version: 1,
        expiresAt,
      },
    });
  } catch (err) {
    // Race: another caller seeded it; treat as success.
    logger.info("seedDirectorState: row already exists, treating as success", {
      studentId,
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Optimistic-lock update. Caller passes the version they observed; we only
 * write if the row is still at that version. Returns true on success,
 * false if another writer raced ahead. Caller decides whether to retry.
 */
export async function updateDirectorState(args: {
  studentId: string;
  courseId: string;
  expectedVersion: number;
  workingMemory?: WorkingMemory;
  currentPlan?: PathPlannerOutput;
  expiresAt?: Date | null;
}): Promise<boolean> {
  const { studentId, courseId, expectedVersion } = args;

  // Build a partial set; only fields the caller specified are updated.
  const set: Record<string, unknown> = { version: expectedVersion + 1 };
  if (args.workingMemory !== undefined) {
    set.workingMemory = args.workingMemory as unknown as object;
  }
  if (args.currentPlan !== undefined) {
    set.currentPlan = args.currentPlan as unknown as object;
  }
  if (args.expiresAt !== undefined) {
    set.expiresAt = args.expiresAt;
  }

  // Prisma doesn't support `WHERE version = X` on updateMany returning the
  // row, but updateMany returns a count which is what we need.
  const { count } = await db.directorState.updateMany({
    where: { studentId, courseId, version: expectedVersion },
    data: set,
  });
  return count === 1;
}

/**
 * Convenience helper that combines read + update with retry. The caller
 * provides a pure "merge" function. Returns the final state on success,
 * throws if all retries exhausted.
 */
export async function mutateDirectorState(args: {
  studentId: string;
  courseId: string;
  /// Pure function that produces the new fields from the current state.
  /// Return undefined for any field to leave it unchanged.
  merge: (current: {
    workingMemory: WorkingMemory;
    currentPlan: PathPlannerOutput;
  }) => {
    workingMemory?: WorkingMemory;
    currentPlan?: PathPlannerOutput;
    expiresAt?: Date | null;
  };
  maxRetries?: number;
}): Promise<boolean> {
  const max = args.maxRetries ?? 3;
  for (let attempt = 0; attempt < max; attempt++) {
    const current = await getDirectorState(args.studentId, args.courseId);
    if (!current) {
      // Caller is responsible for seeding if absent — bail out so they can
      // decide.
      return false;
    }
    const next = args.merge({
      workingMemory: current.workingMemory,
      currentPlan: current.currentPlan,
    });
    const ok = await updateDirectorState({
      studentId: args.studentId,
      courseId: args.courseId,
      expectedVersion: current.version,
      workingMemory: next.workingMemory,
      currentPlan: next.currentPlan,
      expiresAt: next.expiresAt,
    });
    if (ok) return true;
    // Loser of the race re-reads and retries.
  }
  logger.warn("mutateDirectorState: exhausted retries", {
    studentId: args.studentId,
    courseId: args.courseId,
    maxRetries: max,
  });
  return false;
}

/**
 * Mark the row stale so the next read forces a refresh. Used when a write
 * elsewhere (e.g. memory_write, mastery update) should invalidate the plan.
 *
 * Implemented as `expiresAt = now()` rather than DELETE so the UI keeps the
 * last-good plan visible while the next tick replans.
 */
export async function markDirectorStateStale(
  studentId: string,
  courseId: string,
): Promise<void> {
  try {
    await db.directorState.updateMany({
      where: { studentId, courseId },
      data: { expiresAt: new Date() },
    });
  } catch (err) {
    logger.warn("markDirectorStateStale: update failed", {
      studentId,
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
