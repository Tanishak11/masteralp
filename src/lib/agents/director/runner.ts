import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "../council/dispatch";
import { tacticianAgent } from "../definitions/council";
import type { TacticianInput } from "../definitions/council";
import { type PathPlannerOutput } from "../definitions/path-planner";
import type { AgentTrace } from "../types";
import { getUpcomingClass, type UpcomingClass } from "@/lib/services/upcoming-class";
import { getStudentCourseMastery } from "@/lib/services/mastery";
import {
  getDirectorState,
  seedDirectorState,
  updateDirectorState,
} from "./state";
import {
  buildStateFingerprint,
  logPhaseDecisionOutcome,
  maybeApplyPhasePolicyOverride,
} from "./phase-policy";
import { runCouncilSession } from "../council/session";
import type { AtlasConductorOutput } from "../definitions/atlas-conductor";
import type { ResourceRef } from "@/lib/types/path";

/**
 * Director runner — Phase 1 entry point.
 *
 * Public contract is back-compatible with the legacy `getPathPlan`:
 *
 *   {
 *     payload:     PathPlannerOutput,
 *     generatedAt: string,
 *     source:      "director-cached" | "director-fresh",
 *     trace?:      AgentTrace,
 *   }
 *
 * The shape matches `PathPlanResult` so the existing API route, RSC pages,
 * and JourneyPathClient need no changes during the cutover. Internally,
 * persistence moves from the request-scoped LRU + PathPlanCache to
 * DirectorState.
 *
 * In Phase 1 the planning brain is still the existing `pathPlannerAgent`.
 * Phase 3 swaps the call to a council dispatch; the runner contract here
 * doesn't change.
 *
 * Refresh policy:
 *   - First read for a (student, course): seed via fresh planner call.
 *   - Subsequent reads: return cached state unless `expiresAt` is past or
 *     `force` is set. (Event-driven invalidation is layered on by tick.ts.)
 *
 * Failure mode: if the planner throws and we have a prior plan, we keep
 * serving it (don't break the page). If we don't have one, we surface the
 * error so the caller can return 503 — matches existing behavior.
 */

export type DirectorPlanResult = {
  payload: PathPlannerOutput;
  generatedAt: string;
  source: "director-cached" | "director-fresh";
  trace?: AgentTrace;
  /** The next scheduled class meeting, when one exists. Always re-read on
   *  every call (including cache hits) because lesson schedules change
   *  daily — they're not part of the cached plan. */
  upcomingClass: UpcomingClass | null;
  /** V1 — populated only when ATLAS_COUNCIL_SESSION_V1 is on AND the
   *  council synthesis succeeded on this fresh refresh. Legacy callers
   *  ignore this field; the new study-plan service reads it. Cached
   *  paths return undefined (the flag-on path skips the cache and
   *  always generates a fresh recommendation row in V1 — kept simple
   *  on purpose). */
  conductorOutput?: AtlasConductorOutput;
  /** V1 — id of the StudyPlanRecommendation row the council synthesis
   *  persisted, when applicable. Lets callers (e.g. the new GET
   *  /api/study-plan endpoint) skip a re-query. */
  recommendationId?: string;
  /** V2 — validated grounded resources the Curator pinned (up to 3),
   *  empty when Curator skipped/failed/timed out or no chunkId
   *  survived validation. Same shape as `StudyPlanRecommendation.resources`.
   *  Threaded through `intelligence-layer` into `ConductorReasoning`
   *  so ReasoningDrawer can render the "Refer back to" rail. */
  resources?: ResourceRef[];
};

/**
 * V1 feature flag for the Atlas Conductor council session. When unset
 * or any value other than "1", `getDirectorPlan` keeps its legacy
 * single-Tactician behavior verbatim. Mirrors the pattern used by
 * ATLAS_EDU_TRACE_CAPTURE in src/lib/agents/orchestrator.ts.
 */
function isCouncilSessionV1Enabled(): boolean {
  return process.env.ATLAS_COUNCIL_SESSION_V1 === "1";
}

/**
 * Soft TTL for the Director state. Longer than the legacy 30 min because
 * incremental ticks keep the working memory fresh between full replans;
 * the TTL is just a backstop for "no events for a long time".
 */
const SOFT_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export async function getDirectorPlan(opts: {
  studentId: string;
  courseId: string;
  universityId?: string | null;
  force?: boolean;
}): Promise<DirectorPlanResult> {
  const { studentId, courseId, force } = opts;

  if (!force) {
    const cached = await getDirectorState(studentId, courseId);
    if (cached && (!cached.expiresAt || cached.expiresAt > new Date())) {
      // Always refresh upcomingClass — lessons drift daily; the cached
      // plan persisted them stale otherwise.
      const upcomingClass = await getUpcomingClass(courseId);
      return {
        payload: cached.currentPlan,
        generatedAt: cached.generatedAt.toISOString(),
        source: "director-cached",
        upcomingClass,
      };
    }
  }

  // Phase 3: fresh plan now goes through the council. The Tactician owns
  // the next-action call; future phases add Strategist (week horizon)
  // and merge outputs. The output schema is identical to the legacy
  // PathPlannerOutput so nothing downstream has to change.
  //
  // V4.0: parallelize the mastery read with the other Director-side
  // fetches and feed it into the Tactician as `masteryDigest`. The
  // Tactician now skips its `get_mastery_snapshot` tool call when the
  // digest is present, eliminating a model→tool round-trip on every
  // refresh. If the mastery read fails for any reason, fall back to
  // null and the Tactician calls the tool as before — preserves V3.3
  // behavior exactly.
  const [cachedSnapshot, upcomingClass, masteryDigest] = await Promise.all([
    getDirectorState(studentId, courseId),
    getUpcomingClass(courseId),
    buildMasteryDigest(studentId, courseId).catch((err) => {
      logger.warn("buildMasteryDigest failed; Tactician will fall back to tool", {
        studentId,
        courseId,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }),
  ]);
  const result = await councilCall({
    agent: tacticianAgent,
    ctx: {
      studentId,
      courseId,
      universityId: opts.universityId ?? null,
    },
    input: {
      studentId,
      courseId,
      lastEvent: null,
      signalDigest: cachedSnapshot
        ? {
            recentAccuracy: cachedSnapshot.workingMemory.signalDigest.recentAccuracy,
            consecutiveCorrect:
              cachedSnapshot.workingMemory.signalDigest.consecutiveCorrect,
            consecutiveWrong:
              cachedSnapshot.workingMemory.signalDigest.consecutiveWrong,
            lastSessionAt:
              cachedSnapshot.workingMemory.signalDigest.lastSessionAt,
          }
        : null,
      upcomingClass: upcomingClass
        ? {
            lessonId: upcomingClass.lessonId,
            title: upcomingClass.title,
            kind: upcomingClass.kind,
            whenLabel: upcomingClass.whenLabel,
            scheduledAtIso: upcomingClass.scheduledAt.toISOString(),
            topicNames: upcomingClass.topicNames,
            conceptIds: upcomingClass.conceptIds,
            estimatedPrepMinutes: upcomingClass.estimatedPrepMinutes,
          }
        : null,
      masteryDigest,
    } satisfies TacticianInput,
  });

  // Phase 12c — phase-decision policy override seam. v1 always returns
  // null; PR-3b swaps in ONNX inference behind the same contract so this
  // runner doesn't change again. The Tactician's output is the floor;
  // override only fires when the policy is more confident.
  const tacticianOutput = result.output;
  const tacticianConfidence =
    typeof tacticianOutput.bestNextAction?.why?.evidence?.confidencePct === "number"
      ? tacticianOutput.bestNextAction.why.evidence.confidencePct / 100
      : null;
  const decisionConceptId = tacticianOutput.bestNextAction?.conceptId ?? null;
  const stateFingerprint = buildStateFingerprint({
    workingMemory: cachedSnapshot?.workingMemory ?? null,
    tacticianOutput,
  });
  const policyOverride = await maybeApplyPhasePolicyOverride({
    studentId,
    courseId,
    conceptId: decisionConceptId,
    stateFingerprint,
    tacticianOutput,
    tacticianConfidence,
  });
  const payload: PathPlannerOutput = policyOverride?.payload ?? tacticianOutput;

  // Fire-and-forget log for the offline RL training corpus. NEVER block a
  // plan refresh on this write — the row is observability + future training,
  // not a user-facing path.
  void logPhaseDecisionOutcome({
    studentId,
    courseId,
    conceptId: decisionConceptId,
    directorTickId: null,
    stateFingerprint,
    chosenPhase: tacticianOutput.bestNextAction?.kind ?? "unknown",
    tacticianConfidence,
    policyOverride,
  });

  const generatedAt = new Date();
  const expiresAt = new Date(generatedAt.getTime() + SOFT_TTL_MS);

  // Upsert: seed if absent, otherwise optimistic-lock update.
  // Re-use `cachedSnapshot` taken before the council call so we don't
  // do a second read just to discover whether to seed or update.
  if (!cachedSnapshot) {
    await seedDirectorState({
      studentId,
      courseId,
      initialPlan: payload,
      expiresAt,
    });
  } else {
    const ok = await updateDirectorState({
      studentId,
      courseId,
      expectedVersion: cachedSnapshot.version,
      workingMemory: { ...cachedSnapshot.workingMemory, status: "READY" },
      currentPlan: payload,
      expiresAt,
    });
    if (!ok) {
      // Lost a race; the new plan from the winning writer is fine.
      logger.info("Director: lost optimistic-lock race on refresh, using winner's plan", {
        studentId,
        courseId,
      });
    }
  }

  // Persist the agent trace to the tick log so /ops can replay reasoning.
  await recordTickLog({
    studentId,
    courseId,
    triggeredBy: cachedSnapshot ? "MANUAL_PULL" : "COLD_START",
    eventRef: null,
    trace: result.trace,
    durationMs: durationFromTrace(result.trace),
    agentsCalled: [result.agentId],
  });

  // ─── V1 — Atlas Conductor council session (flag-gated) ─────────
  //
  // Tactician's payload is already finalized + persisted above; this
  // branch RUNS AFTER and never delays the legacy hot path. If the
  // council synthesis fails or the flag is off, the function returns
  // the legacy shape unchanged.
  let conductorOutput: AtlasConductorOutput | undefined;
  let recommendationId: string | undefined;
  let resources: ResourceRef[] | undefined;
  if (isCouncilSessionV1Enabled()) {
    try {
      const diagnosticianInput = await maybeBuildDiagnosticianInputForPath({
        studentId,
        courseId,
        cachedSnapshot,
      });
      const session = await runCouncilSession({
        ctx: {
          studentId,
          courseId,
          universityId: opts.universityId ?? null,
        },
        tacticianOutput: payload,
        tacticianTrace: result.trace,
        diagnosticianInput,
        capstoneEvent: deriveCapstoneFromUpcomingClass(upcomingClass),
        surface: "path-hero",
      });
      conductorOutput = session.conductorOutput;
      recommendationId = session.recommendationId;
      resources = session.resources;
    } catch (err) {
      // V1 fail-safe: any council error → carry on with the legacy
      // payload. Legacy surfaces continue to work; only the new
      // /api/study-plan path is affected.
      logger.warn("getDirectorPlan: council session failed, returning legacy payload", {
        studentId,
        courseId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    payload,
    generatedAt: generatedAt.toISOString(),
    source: "director-fresh",
    trace: result.trace,
    upcomingClass,
    conductorOutput,
    recommendationId,
    resources,
  };
}

/**
 * Mark the Director state stale (the next read will refresh). Cheap; called
 * from places that previously called invalidatePathPlanCache.
 */
export async function invalidateDirectorPlan(
  studentId: string,
  courseId: string,
): Promise<void> {
  try {
    await db.directorState.updateMany({
      where: { studentId, courseId },
      data: { expiresAt: new Date() },
    });
  } catch (err) {
    logger.warn("invalidateDirectorPlan: update failed", {
      studentId,
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Background warm-up: kick a fresh plan generation so the next visit to
 * Today never cold-starts. Fire-and-forget. Replaces warmPathPlanCache.
 */
export function warmDirectorPlan(
  studentId: string,
  courseId: string,
  universityId?: string | null,
): void {
  void getDirectorPlan({
    studentId,
    courseId,
    universityId,
    force: true,
  }).catch((err) => {
    logger.warn("warmDirectorPlan: planner failed", {
      studentId,
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  });
}

// ---------------------------------------------------------------------------
// Helpers (private)
// ---------------------------------------------------------------------------

function durationFromTrace(trace: AgentTrace): number {
  const start = Date.parse(trace.startedAt);
  const end = Date.parse(trace.completedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  return Math.max(0, end - start);
}

/**
 * V4.0 — build the mastery snapshot the Tactician would otherwise fetch
 * via its `get_mastery_snapshot` tool. Same two reads the tool does
 * (`getStudentCourseMastery` + `overallReadiness.findUnique`), trimmed
 * to the same shape, but issued here so they parallelize with the
 * Director's other reads. Returns null when there's no readiness row
 * yet — the Tactician's tool path handles that case identically.
 */
async function buildMasteryDigest(
  studentId: string,
  courseId: string,
): Promise<NonNullable<TacticianInput["masteryDigest"]>> {
  type Snap = Awaited<ReturnType<typeof getStudentCourseMastery>>;
  // Each inner call is wrapped in `Promise.resolve().then(...)` so that a
  // synchronous throw during the array's argument evaluation (e.g. when
  // `db.overallReadiness` is undefined under a test mock) becomes a
  // proper promise rejection that `Promise.all` observes — instead of
  // the throw aborting array construction and orphaning the other
  // already-evaluated rejected promise. In production both accessors
  // exist and this is overhead-free.
  const [mastery, readiness] = await Promise.all([
    Promise.resolve().then(() => getStudentCourseMastery(studentId, courseId)),
    Promise.resolve().then(() =>
      db.overallReadiness.findUnique({
        where: { studentId_courseId: { studentId, courseId } },
        select: { readinessScore: true, readinessLabel: true, updatedAt: true },
      }),
    ),
  ]);
  return {
    concepts: mastery.concepts.map((c: Snap["concepts"][number]) => ({
      conceptId: c.conceptId,
      name: c.concept.name,
      score: c.score,
      level: c.level,
      hasMisconceptions: c.hasMisconceptions,
      isUnstable: c.isUnstable,
    })),
    topics: mastery.topics.map((t: Snap["topics"][number]) => ({
      topicId: t.topicId,
      name: t.topic.name,
      score: t.score,
      level: t.level,
    })),
    overall: readiness
      ? {
          score: readiness.readinessScore,
          label: readiness.readinessLabel,
          updatedAt: readiness.updatedAt.toISOString(),
        }
      : null,
  };
}

/**
 * V1 — derive a capstone event line ("Quiz on Thursday") from the next
 * scheduled class meeting, when one exists. The Conductor surfaces this
 * in the studyPlan section. Null when there's no upcoming class or the
 * upcoming class isn't a graded event.
 */
function deriveCapstoneFromUpcomingClass(
  upcomingClass: UpcomingClass | null,
): string | null {
  if (!upcomingClass) return null;
  // Heuristic: surface only meetings that look like graded events. The
  // existing UpcomingClass.kind values include "lecture" / "lab" /
  // "exam" / "quiz" — we surface only the latter two as capstones.
  const k = upcomingClass.kind.toLowerCase();
  if (!k.includes("exam") && !k.includes("quiz") && !k.includes("test")) {
    return null;
  }
  return `${upcomingClass.title} ${upcomingClass.whenLabel}`.slice(0, 120);
}

/**
 * V1 — assemble the Diagnostician input for a Path-hero refresh, when
 * the signal digest suggests it's worth running. Returns null when the
 * signals look fine (Conductor synthesizes Tactician-only).
 *
 * Trigger: `consecutiveWrong >= 2` OR `recentAccuracy < 0.6`. Both come
 * straight from DirectorState.workingMemory.signalDigest, the same
 * source the Tactician already reads.
 *
 * The conceptId fed in is the most-recently-attempted concept on this
 * (student, course) pair — found via a cheap AttemptResponse lookup.
 * If we can't find one, we skip Diagnostician entirely (no concept =
 * nothing for it to reason about).
 */
async function maybeBuildDiagnosticianInputForPath(args: {
  studentId: string;
  courseId: string;
  cachedSnapshot: Awaited<ReturnType<typeof getDirectorState>>;
}): Promise<
  | {
      conceptId: string;
      recentResponses: Array<{
        questionId: string;
        isCorrect: boolean;
        confidence:
          | "VERY_LOW"
          | "LOW"
          | "MEDIUM"
          | "HIGH"
          | "VERY_HIGH"
          | null;
        timeMs: number | null;
        errorTag: string | null;
      }>;
    }
  | null
> {
  const digest = args.cachedSnapshot?.workingMemory?.signalDigest;
  const consecWrong = digest?.consecutiveWrong ?? 0;
  const recentAcc = digest?.recentAccuracy ?? null;
  const triggered =
    consecWrong >= 2 || (typeof recentAcc === "number" && recentAcc < 0.6);
  if (!triggered) return null;

  // Find the most-recent concept the student attempted in this course.
  // We pull up to 40 recent responses scoped to this course (via the
  // attempt → assessment → courseId join), pick the first non-null
  // concept as our anchor, and pass through the up-to-20 most recent
  // same-concept responses.
  type ConfLevel =
    | "VERY_LOW"
    | "LOW"
    | "MEDIUM"
    | "HIGH"
    | "VERY_HIGH";
  let recent: Array<{
    questionId: string;
    isCorrect: boolean;
    confidence: ConfLevel | null;
    timeMs: number | null;
    errorTag: string | null;
    conceptId: string | null;
  }> = [];
  try {
    const rows = await db.attemptResponse.findMany({
      where: {
        attempt: {
          studentId: args.studentId,
          assessment: { courseId: args.courseId },
        },
        // Only consider responses on questions tagged with at least one
        // concept; concept-less questions (legacy / free-form) can't
        // anchor a Diagnostician call.
        question: { concepts: { some: {} } },
      },
      // AttemptResponse has no createdAt; order by the parent attempt's
      // startedAt (desc) so "most recent" wins.
      orderBy: { attempt: { startedAt: "desc" } },
      take: 40,
      select: {
        questionId: true,
        isCorrect: true,
        confidence: true,
        timeSpent: true,
        errorTag: true,
        question: {
          select: {
            concepts: { select: { conceptId: true }, take: 1 },
          },
        },
      },
    });
    recent = rows.map((r) => ({
      questionId: r.questionId,
      isCorrect: r.isCorrect ?? false,
      confidence: (r.confidence as ConfLevel | null) ?? null,
      timeMs: r.timeSpent,
      errorTag: r.errorTag,
      conceptId: r.question?.concepts[0]?.conceptId ?? null,
    }));
  } catch (err) {
    logger.warn("maybeBuildDiagnosticianInputForPath: query failed; skipping", {
      studentId: args.studentId,
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }

  const conceptId = recent.find((r) => r.conceptId)?.conceptId ?? null;
  if (!conceptId) return null;

  // Filter to responses on the same concept (Diagnostician's input
  // schema accepts up to 20; passing only same-concept rows keeps the
  // signal clean).
  const sameConcept = recent.filter((r) => r.conceptId === conceptId);
  if (sameConcept.length === 0) return null;

  return {
    conceptId,
    recentResponses: sameConcept.slice(0, 20).map((r) => ({
      questionId: r.questionId,
      isCorrect: r.isCorrect,
      confidence: r.confidence,
      timeMs: r.timeMs,
      errorTag: r.errorTag,
    })),
  };
}

/**
 * Append a row to director_ticks. Best-effort — a logging failure must
 * never break a plan refresh.
 *
 * Exported so tick.ts can use it for incremental updates too.
 */
export async function recordTickLog(args: {
  studentId: string;
  courseId: string;
  triggeredBy: import("@/generated/prisma/enums").DirectorTriggerType;
  eventRef: string | null;
  trace: AgentTrace | AgentTrace[] | null;
  durationMs: number;
  agentsCalled?: string[];
  costUsd?: number;
}): Promise<void> {
  const traceArr = Array.isArray(args.trace)
    ? args.trace
    : args.trace
      ? [args.trace]
      : [];
  try {
    await db.directorTick.create({
      data: {
        studentId: args.studentId,
        courseId: args.courseId,
        triggeredBy: args.triggeredBy,
        eventRef: args.eventRef ?? undefined,
        agentsCalled:
          args.agentsCalled ?? traceArr.map((t) => t.agentId).filter(Boolean),
        trace: traceArr as unknown as object,
        durationMs: args.durationMs,
        costUsd: (args.costUsd ?? 0) as unknown as number,
      },
    });
  } catch (err) {
    logger.warn("recordTickLog: insert failed", {
      studentId: args.studentId,
      courseId: args.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
