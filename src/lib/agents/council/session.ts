import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "./dispatch";
import { atlasConductorAgent } from "../definitions/atlas-conductor";
import type { AtlasConductorOutput } from "../definitions/atlas-conductor";
import { diagnosticianAgent } from "../definitions/council/diagnostician";
import type { DiagnosticianOutput } from "../definitions/council/diagnostician";
import type { PathPlannerOutput } from "../definitions/path-planner";
import type { AgentContext, AgentTrace } from "../types";
import {
  COUNCIL_AGENT_DISPLAY_NAMES,
  STUDENT_FACING_BANNED_TOKENS,
  STUDENT_FACING_FIELD_PATHS,
  type AnyCouncilContribution,
  type CouncilAgentId,
  type CouncilSessionResult,
} from "./session-types";

/**
 * runCouncilSession — V1 orchestrator.
 *
 * Mirrors the parallel-allSettled pattern from
 * src/lib/services/analysis-card-builder.ts so a Diagnostician outage
 * never breaks a plan refresh.
 *
 * V1 contract: Tactician's pick is GIVEN (the caller has already run
 * Tactician on the existing hot path — we never delay it). We:
 *   1. Optionally fire Diagnostician in parallel with whatever else the
 *      caller is doing (the caller passes us the Diagnostician input
 *      pre-built or sets it to null to skip).
 *   2. Build a CouncilContribution array from Tactician's output + the
 *      Diagnostician output (when present + successful).
 *   3. Call Atlas Conductor synchronously on the assembled session.
 *   4. Validate the Conductor output for "no agent names in student-
 *      facing fields" + drop attributions that don't trace to a real
 *      contribution.
 *   5. Persist CouncilSession + StudyPlanRecommendation rows.
 *   6. Return the recommendation id + the conductor output.
 *
 * Failure modes:
 *   - Diagnostician errors / times out → log, carry on Tactician-only.
 *     Conductor synthesizes a shorter explanation per its prompt.
 *   - Conductor errors → DON'T persist anything; the caller falls back
 *     to legacy `getDirectorPlan` behavior (the flag-off path).
 *   - DB persist errors → throw; the caller treats it as a refresh
 *     failure and the cached legacy plan keeps serving.
 */

export type RunCouncilSessionInput = {
  ctx: AgentContext;
  /// Tactician's output, ALREADY produced. We never call Tactician here.
  tacticianOutput: PathPlannerOutput;
  /// Tactician's AgentTrace (passed through into the contribution row).
  tacticianTrace: AgentTrace;
  /// When non-null, fire the Diagnostician in parallel. When null, skip
  /// (e.g., `signalDigest.consecutiveWrong < 2` and the caller doesn't
  /// see value in firing it). Conductor handles both cases.
  diagnosticianInput:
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
    | null;
  /// "Quiz on Thursday" or similar — surfaced to the student in
  /// `studyPlan.capstoneEvent`. Null when the course has none.
  capstoneEvent: string | null;
  /// V1: always "path-hero". Future surfaces will branch behavior here.
  surface?: "path-hero" | "in-session" | "today";
};

export async function runCouncilSession(
  input: RunCouncilSessionInput,
): Promise<CouncilSessionResult> {
  const startedAt = Date.now();
  const surface = input.surface ?? "path-hero";

  // ─── 1. Fire Diagnostician (when input present) ────────────
  // Wrap with a soft 1500ms timeout so a slow Diagnostician never holds
  // the Conductor synthesis hostage. Failure or timeout → null brief →
  // Conductor synthesizes Tactician-only.
  const diagnosticianPromise: Promise<{
    output: DiagnosticianOutput;
    trace: AgentTrace;
    durationMs: number;
  } | null> = input.diagnosticianInput
    ? withTimeout(
        (async () => {
          const tStart = Date.now();
          const r = await councilCall({
            agent: diagnosticianAgent,
            ctx: input.ctx,
            input: {
              studentId: input.ctx.studentId,
              courseId: input.ctx.courseId ?? "",
              conceptId: input.diagnosticianInput!.conceptId,
              recentResponses: input.diagnosticianInput!.recentResponses,
            },
          });
          return {
            output: r.output,
            trace: r.trace,
            durationMs: Date.now() - tStart,
          };
        })(),
        1500,
      ).catch((err) => {
        logger.warn(
          "runCouncilSession: diagnostician failed/timed out; carrying on Tactician-only",
          {
            studentId: input.ctx.studentId,
            courseId: input.ctx.courseId,
            error: err instanceof Error ? err.message : String(err),
          },
        );
        return null;
      })
    : Promise.resolve(null);

  const diagnosticianResult = await diagnosticianPromise;

  // ─── 2. Assemble the CouncilContribution array ─────────────
  const contributions: AnyCouncilContribution[] = [];

  // Tactician contribution — always present.
  const tacticianBrief = buildTacticianBrief(input.tacticianOutput);
  contributions.push({
    agentId: "tactician",
    agentDisplayName: COUNCIL_AGENT_DISPLAY_NAMES.tactician,
    brief: tacticianBrief.brief,
    confidence: tacticianBrief.confidence,
    output: input.tacticianOutput,
    durationMs: durationFromTrace(input.tacticianTrace),
    trace: input.tacticianTrace,
  });

  if (diagnosticianResult) {
    const diagBrief = buildDiagnosticianBrief(diagnosticianResult.output);
    contributions.push({
      agentId: "diagnostician",
      agentDisplayName: COUNCIL_AGENT_DISPLAY_NAMES.diagnostician,
      brief: diagBrief.brief,
      confidence: diagBrief.confidence,
      output: diagnosticianResult.output,
      durationMs: diagnosticianResult.durationMs,
      trace: diagnosticianResult.trace,
    });
  }

  // ─── 3. Call Atlas Conductor ──────────────────────────────
  const conductorInput = {
    studentId: input.ctx.studentId,
    courseId: input.ctx.courseId ?? "",
    capstoneEvent: input.capstoneEvent,
    tacticianPick: {
      title: input.tacticianOutput.bestNextAction.title.slice(0, 120),
      summary: input.tacticianOutput.bestNextAction.why.summary.slice(0, 320),
      estimatedMinutes: input.tacticianOutput.bestNextAction.estimatedMinutes,
      conceptName: deriveConceptNameForPick(input.tacticianOutput),
      confidencePct:
        input.tacticianOutput.bestNextAction.why.evidence.confidencePct,
    },
    contributions: contributions.map((c) => ({
      agentId: c.agentId,
      agentDisplayName: c.agentDisplayName,
      brief: c.brief,
      confidence: c.confidence,
    })),
  };

  const conductorResult = await councilCall({
    agent: atlasConductorAgent,
    ctx: input.ctx,
    input: conductorInput,
  });

  // ─── 4. Post-output safety checks ─────────────────────────
  // 4a. Drop attributions whose agentId isn't in the contributions list.
  const validAgentIds = new Set<CouncilAgentId>(
    contributions.map((c) => c.agentId),
  );
  const droppedAttributions: string[] = [];
  const filteredAttributions = (conductorResult.output.attributions ?? []).filter(
    (a) => {
      if (!validAgentIds.has(a.agentId as CouncilAgentId)) {
        droppedAttributions.push(a.agentId);
        return false;
      }
      return true;
    },
  );
  if (droppedAttributions.length > 0) {
    logger.warn("atlas-conductor.attribution.dropped", {
      studentId: input.ctx.studentId,
      courseId: input.ctx.courseId,
      droppedAgentIds: droppedAttributions,
    });
  }

  const sanitizedOutput: AtlasConductorOutput = {
    ...conductorResult.output,
    attributions: filteredAttributions,
  };

  // 4b. Lint: reject if any banned agent-name token leaked into a
  //     student-facing field. Throw — the caller falls back to legacy.
  //     V2 will retry the Conductor with feedback; V1 is fail-safe.
  const leak = findBannedTokenLeak(sanitizedOutput);
  if (leak) {
    logger.warn("atlas-conductor.banned-token-leak", {
      studentId: input.ctx.studentId,
      courseId: input.ctx.courseId,
      token: leak.token,
      sample: leak.sample,
    });
    throw new Error(
      `atlas-conductor leaked banned token "${leak.token}" in student-facing field; falling back`,
    );
  }

  // ─── 5. Persist CouncilSession + StudyPlanRecommendation ──
  const totalDurationMs = Date.now() - startedAt;
  const totalCostUsd = 0; // V1: tracked via existing AIUsageEvent per-call;
  // aggregate cost rollup is V2+. Store 0 here.

  const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000); // 6h, mirrors DirectorState SOFT_TTL_MS

  const persistedSession = await db.councilSession.create({
    data: {
      studentId: input.ctx.studentId,
      courseId: input.ctx.courseId ?? "",
      surface,
      contributions: contributions as unknown as object,
      conductorOutput: sanitizedOutput as unknown as object,
      costUsd: totalCostUsd,
      durationMs: totalDurationMs,
      agentsCalled: contributions.map((c) => c.agentId),
    },
  });

  // Mark any prior active recommendations as superseded so the GET
  // route always returns the freshest one. V1: simple status flip;
  // we don't store a "superseded" status (only active/started/completed)
  // — instead we rely on createdAt desc + status="active" filter. So we
  // just create a new row.
  const recommendation = await db.studyPlanRecommendation.create({
    data: {
      studentId: input.ctx.studentId,
      courseId: input.ctx.courseId ?? "",
      councilSessionId: persistedSession.id,
      title: sanitizedOutput.nextBestAction.title,
      summary: sanitizedOutput.nextBestAction.body,
      estimatedMinutes: sanitizedOutput.nextBestAction.estimatedMinutes,
      successCriteria: sanitizedOutput.nextBestAction.successCriteria,
      studyPlan: sanitizedOutput.studyPlan as unknown as object,
      reasoningCard: sanitizedOutput.reasoningCard as unknown as object,
      misconceptionInsight: sanitizedOutput.misconceptionInsight,
      confidenceInsight: sanitizedOutput.confidenceInsight,
      status: "active",
      expiresAt,
    },
  });

  logger.info("runCouncilSession: assembled", {
    studentId: input.ctx.studentId,
    courseId: input.ctx.courseId,
    sessionId: persistedSession.id,
    recommendationId: recommendation.id,
    agentsCalled: contributions.map((c) => c.agentId),
    durationMs: totalDurationMs,
    droppedAttributionCount: droppedAttributions.length,
  });

  return {
    sessionId: persistedSession.id,
    recommendationId: recommendation.id,
    conductorOutput: sanitizedOutput,
    contributions,
    costUsd: totalCostUsd,
    durationMs: totalDurationMs,
  };
}

// ─── Brief builders (pure, unit-testable) ────────────────────────

/**
 * Build a one-line brief that the Conductor narrates from. Tactician's
 * brief carries the chosen action + confidence + a hint at the why.
 * Capped at 200 chars (matches Conductor's input schema).
 */
export function buildTacticianBrief(out: PathPlannerOutput): {
  brief: string;
  confidence: number;
} {
  const a = out.bestNextAction;
  const conf = a.why.evidence.confidencePct / 100;
  // Take the strongest evidence line, fall back to the why summary.
  const ev =
    a.why.evidence.fromMastery ??
    a.why.evidence.fromAssessment ??
    a.why.evidence.fromDeadline ??
    a.why.evidence.fromMaterial ??
    a.why.evidence.fromMemory ??
    a.why.summary;
  const brief = `Picked "${truncate(a.title, 60)}" (~${a.estimatedMinutes}min, conf ${Math.round(
    a.why.evidence.confidencePct,
  )}%): ${truncate(ev, 100)}`;
  return { brief: truncate(brief, 200), confidence: conf };
}

/**
 * Build a one-line brief from Diagnostician's posterior. We surface the
 * top misconception (if any), or the prereq gap, or a calm fallback.
 * Confidence is the highest probability in the posterior, falling back
 * to the prereq-gap confidence.
 */
export function buildDiagnosticianBrief(out: DiagnosticianOutput): {
  brief: string;
  confidence: number;
} {
  const top = out.posteriorOverMisconceptions[0];
  if (top && top.probability >= 0.4) {
    return {
      brief: `Top misconception: ${truncate(top.label, 120)} (P=${top.probability.toFixed(2)})`,
      confidence: top.probability,
    };
  }
  if (out.prereqGap) {
    return {
      brief: `Prereq gap suspected on ${truncate(out.prereqGap.conceptId, 80)} (conf ${out.prereqGap.confidence.toFixed(2)})`,
      confidence: out.prereqGap.confidence,
    };
  }
  if (out.rationale) {
    return {
      brief: truncate(out.rationale, 200),
      confidence: 0.4,
    };
  }
  return {
    brief: "No specific misconception pattern surfaced from recent responses.",
    confidence: 0.3,
  };
}

// ─── Lint / safety helpers ───────────────────────────────────────

/**
 * Scan every student-facing field for any banned agent-name token.
 * Returns the first hit (or null when clean). Case-insensitive,
 * word-boundary-matched so "tactician" hits but "tactical" doesn't.
 */
export function findBannedTokenLeak(
  out: AtlasConductorOutput,
): { token: string; sample: string } | null {
  for (const path of STUDENT_FACING_FIELD_PATHS) {
    const text = path(out);
    if (!text) continue;
    for (const tok of STUDENT_FACING_BANNED_TOKENS) {
      const re = new RegExp(`\\b${tok}\\b`, "i");
      if (re.test(text)) {
        return { token: tok, sample: text.slice(0, 160) };
      }
    }
  }
  return null;
}

// ─── Internal utilities ─────────────────────────────────────────

function deriveConceptNameForPick(out: PathPlannerOutput): string | null {
  const conceptId = out.bestNextAction.conceptId;
  if (!conceptId) return null;
  const node = out.mountainNodes.find((n) => n.id === conceptId);
  return node?.name ?? null;
}

function durationFromTrace(trace: AgentTrace): number {
  const start = Date.parse(trace.startedAt);
  const end = Date.parse(trace.completedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  return Math.max(0, end - start);
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/**
 * Soft timeout helper — resolves to the original promise's value or
 * rejects with a "timeout" Error after `ms` ms. The underlying promise
 * keeps running (we don't have AbortController plumbed end-to-end yet);
 * its eventual settlement is dropped. V2 wires AbortSignal through.
 */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
