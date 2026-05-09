import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { councilCall } from "./dispatch";
import { atlasConductorAgent } from "../definitions/atlas-conductor";
import type { AtlasConductorOutput } from "../definitions/atlas-conductor";
import { diagnosticianAgent } from "../definitions/council/diagnostician";
import type { DiagnosticianOutput } from "../definitions/council/diagnostician";
import { curatorAgent } from "../definitions/council/curator";
import type { CuratorOutput } from "../definitions/council/curator";
import type { PathPlannerOutput } from "../definitions/path-planner";
import type { AgentContext, AgentTrace } from "../types";
import type { ResourceRef } from "@/lib/types/path";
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
 *   1. Fire Diagnostician + Curator in parallel (both fail-soft).
 *      Diagnostician fires only when the caller built input for it.
 *      Curator fires whenever Tactician picked a concept.
 *   2. Build a CouncilContribution array from Tactician's output +
 *      whichever specialists succeeded.
 *   3. Call Atlas Conductor synchronously on the assembled session.
 *   4. Validate the Conductor output for "no agent names in student-
 *      facing fields" + drop attributions that don't trace to a real
 *      contribution.
 *   5. Validate Curator's chunkIds against the requested course +
 *      student-visibility + processing status. Take up to 3.
 *   6. Persist CouncilSession + StudyPlanRecommendation rows.
 *   7. Return the recommendation id + the conductor output + the
 *      validated resources (so callers can render the chip rail
 *      without re-querying).
 *
 * Failure modes:
 *   - Diagnostician errors / times out → log, carry on Tactician-only.
 *     Conductor synthesizes a shorter explanation per its prompt.
 *   - Curator errors / times out → log, carry on without grounded
 *     materials. `resources` is empty; the drawer hides the rail.
 *   - Curator returns chunkIds that don't validate → drop them; if
 *     none survive, `resources` is empty.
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
  const courseId = input.ctx.courseId ?? "";

  // ─── 1. Fire Diagnostician + Curator in parallel ──────────────
  //
  // Both are specialists feeding the Conductor; neither depends on the
  // other. Each is wrapped in its own withTimeout + .catch(()=>null) so
  // a failure in one branch never cancels the other and never breaks
  // the Conductor synthesis. We use Promise.all here only because both
  // promises are guaranteed to resolve (their .catch turns rejection
  // into null) — Promise.allSettled would be redundant.
  //
  // Diagnostician: fires only when the caller built input for it (the
  // signal-digest trigger lives in the caller). 1500ms cap.
  //
  // Curator (V2): fires only when Tactician picked a concept; uses a
  // 2000ms cap (slightly looser than Diagnostician — Curator runs a
  // tool-loop). Failure or timeout → no Curator contribution and
  // empty resources; UI hides the rail.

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
              courseId,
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
            courseId,
            error: err instanceof Error ? err.message : String(err),
          },
        );
        return null;
      })
    : Promise.resolve(null);

  const curatorConceptId = input.tacticianOutput.bestNextAction.conceptId;
  const curatorPromise: Promise<{
    output: CuratorOutput;
    trace: AgentTrace;
    durationMs: number;
  } | null> = curatorConceptId && courseId
    ? withTimeout(
        (async () => {
          const tStart = Date.now();
          const r = await councilCall({
            agent: curatorAgent,
            ctx: input.ctx,
            input: {
              studentId: input.ctx.studentId,
              courseId,
              conceptId: curatorConceptId,
              intentHint: buildCuratorIntentHint(input.tacticianOutput),
              strategy: null,
            },
          });
          return {
            output: r.output,
            trace: r.trace,
            durationMs: Date.now() - tStart,
          };
        })(),
        2000,
      ).catch((err) => {
        logger.warn(
          "runCouncilSession: curator failed/timed out; carrying on without grounded resources",
          {
            studentId: input.ctx.studentId,
            courseId,
            error: err instanceof Error ? err.message : String(err),
          },
        );
        return null;
      })
    : Promise.resolve(null);

  const [diagnosticianResult, curatorResult] = await Promise.all([
    diagnosticianPromise,
    curatorPromise,
  ]);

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

  // V2 — Curator contribution + validated grounded resources. We
  // validate chunk IDs against the requested course BEFORE adding the
  // contribution: if every chunkId fails validation, we drop the
  // contribution entirely (the Conductor has nothing to ground in,
  // so adding a "Curator pinned 0 sections" brief would just bloat
  // the prompt without changing the synthesis).
  let validatedResources: ResourceRef[] = [];
  if (curatorResult) {
    validatedResources = await validateAndShapeResources(
      curatorResult.output.materials,
      courseId,
    );
    if (validatedResources.length > 0) {
      const curBrief = buildCuratorBrief(validatedResources);
      contributions.push({
        agentId: "curator",
        agentDisplayName: COUNCIL_AGENT_DISPLAY_NAMES.curator,
        brief: curBrief.brief,
        confidence: curBrief.confidence,
        output: curatorResult.output,
        durationMs: curatorResult.durationMs,
        trace: curatorResult.trace,
      });
    } else {
      logger.info("runCouncilSession: curator returned no validated chunks", {
        studentId: input.ctx.studentId,
        courseId,
        candidateChunkCount: curatorResult.output.materials.length,
      });
    }
  }

  // ─── 3. Call Atlas Conductor ──────────────────────────────
  const conductorInput = {
    studentId: input.ctx.studentId,
    courseId,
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
      courseId,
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
      courseId,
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
      courseId,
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
      courseId,
      councilSessionId: persistedSession.id,
      title: sanitizedOutput.nextBestAction.title,
      summary: sanitizedOutput.nextBestAction.body,
      estimatedMinutes: sanitizedOutput.nextBestAction.estimatedMinutes,
      successCriteria: sanitizedOutput.nextBestAction.successCriteria,
      studyPlan: sanitizedOutput.studyPlan as unknown as object,
      reasoningCard: sanitizedOutput.reasoningCard as unknown as object,
      misconceptionInsight: sanitizedOutput.misconceptionInsight,
      confidenceInsight: sanitizedOutput.confidenceInsight,
      resources: validatedResources as unknown as object,
      status: "active",
      expiresAt,
    },
  });

  logger.info("runCouncilSession: assembled", {
    studentId: input.ctx.studentId,
    courseId,
    sessionId: persistedSession.id,
    recommendationId: recommendation.id,
    agentsCalled: contributions.map((c) => c.agentId),
    durationMs: totalDurationMs,
    droppedAttributionCount: droppedAttributions.length,
    resourceCount: validatedResources.length,
  });

  return {
    sessionId: persistedSession.id,
    recommendationId: recommendation.id,
    conductorOutput: sanitizedOutput,
    contributions,
    costUsd: totalCostUsd,
    durationMs: totalDurationMs,
    resources: validatedResources,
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

/**
 * Build the Curator's `intentHint` — a free-form retrieval bias string
 * the agent uses to favor materials that fit Tactician's chosen action.
 * Capped at 280 chars (Curator's input schema cap).
 */
export function buildCuratorIntentHint(out: PathPlannerOutput): string {
  const a = out.bestNextAction;
  const hint = `Help with: ${a.title}. Why: ${a.why.summary}`;
  return truncate(hint, 280);
}

/**
 * Build a one-line brief for the Curator's contribution. The brief
 * describes WHICH grounded materials Curator pinned (post-validation,
 * so cross-course / hallucinated chunkIds are already gone). The
 * Conductor's prompt uses this to surface a single section-citing
 * evidence bullet — the bullet text itself is generated by the model,
 * NOT pulled from the brief verbatim.
 *
 * Confidence: 0.8 when at least one chunk validated (the Curator did
 * its job); 0.4 fallback otherwise (kept for symmetry with other
 * brief builders, though this branch is unreachable in production
 * because runCouncilSession only calls buildCuratorBrief when
 * `validated.length > 0`).
 */
export function buildCuratorBrief(validated: ResourceRef[]): {
  brief: string;
  confidence: number;
} {
  if (validated.length === 0) {
    return {
      brief: "No grounded materials available for this concept yet.",
      confidence: 0.4,
    };
  }
  const labels = validated.map((r) => `'${truncate(r.displayLabel, 60)}'`).join(", ");
  const brief = `Pinned ${validated.length} grounded section${
    validated.length === 1 ? "" : "s"
  }: ${labels}`;
  return { brief: truncate(brief, 200), confidence: 0.8 };
}

/**
 * V2 — chunk-ID validator. Curator's `materials` array contains
 * chunkIds chosen by the model after a retrieve_material tool call.
 * Even though that tool already filters by audience="student" and the
 * caller scoped retrieval to the course's materials, defense in depth:
 * re-verify every chunkId at persist time. The model's tool loop CAN
 * fabricate chunkIds, and a stale chunk (e.g., a Material the
 * professor flipped to studentUse=false yesterday) shouldn't sneak
 * into the persisted recommendation.
 *
 * Validation rule:
 *   - chunk row exists in MaterialChunk
 *   - chunk.material.courseId === requested courseId
 *   - chunk.material.studentUse === true
 *   - chunk.material.processingStatus === READY
 * Drop everything that doesn't satisfy ALL four.
 *
 * Then take the FIRST 3 surviving entries (preserve Curator's ranking
 * — it sorted by relevance) and shape them into ResourceRef objects
 * the drawer can render directly.
 */
export async function validateAndShapeResources(
  curatorMaterials: CuratorOutput["materials"],
  courseId: string,
): Promise<ResourceRef[]> {
  if (curatorMaterials.length === 0 || !courseId) return [];

  const candidateIds = Array.from(
    new Set(curatorMaterials.map((m) => m.chunkId).filter(Boolean)),
  );
  if (candidateIds.length === 0) return [];

  const valid = await db.materialChunk.findMany({
    where: {
      id: { in: candidateIds },
      material: {
        courseId,
        studentUse: true,
        processingStatus: "READY",
      },
    },
    select: {
      id: true,
      pageNumber: true,
      sectionTitle: true,
      material: { select: { title: true } },
    },
  });

  const byId = new Map(valid.map((c) => [c.id, c]));
  const out: ResourceRef[] = [];
  for (const m of curatorMaterials) {
    if (out.length >= 3) break;
    const chunk = byId.get(m.chunkId);
    if (!chunk) continue;
    const sectionTitle = chunk.sectionTitle ?? m.sectionTitle ?? null;
    out.push({
      chunkId: m.chunkId,
      materialTitle: chunk.material.title,
      sectionTitle,
      pageNumber: chunk.pageNumber ?? null,
      displayLabel: sectionTitle
        ? `${chunk.material.title} · ${sectionTitle}`
        : chunk.material.title,
      relevanceReason: m.relevanceReason.slice(0, 280),
    });
  }
  return out;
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
