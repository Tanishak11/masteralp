/**
 * Intelligence Layer — Path 100× orchestrator (plan §7.5).
 *
 * Composes the rich working memory + the existing Tactician output +
 * deterministic alternative generation + reasoning chain + predictive
 * sparkline into the unified `IntelligenceResult` shape that downstream
 * view-models consume.
 *
 * Why this layer exists:
 *   The Director runner returns a `PathPlannerOutput` (Tactician's
 *   single best action). The new Path hub needs *more*: alternatives
 *   the student can swap to, a reasoning chain, an emotional tone read,
 *   and a 7-day projected mastery curve.
 *
 *   Building these on top of the existing Director runner — instead of
 *   rewriting it — keeps every existing /tutor, /homework, /memory
 *   surface unbroken while the new Path/Today surfaces consume the
 *   richer payload.
 *
 * Current status (P2 MVP):
 *   - Tactician runs once via the existing Director runner; alternatives
 *     are generated *deterministically* from the working-memory digest
 *     (a "shorter version" + a "review of recently-touched concept"
 *     pattern). True 3-candidate ensemble where Tactician returns 3
 *     candidates and Verifier scores each is staged for P2e once we
 *     extend Tactician's output schema.
 *   - Coach rewrite (turning Tactician's `bestNextAction.title` into the
 *     adaptive plain-English action sentence) lives in P3 alongside the
 *     hero component. We pass through Tactician's `title` here unchanged.
 *   - Predictive curve uses default BKT params when no cohort fit exists.
 *   - Phase-policy override is honored by `getDirectorPlan` upstream;
 *     this layer reads the override-applied output as-is.
 *
 * Pure orchestration. No DB mutations.
 */

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getDirectorPlan } from "@/lib/agents/director/runner";
import { readKnowledgeState } from "@/lib/services/knowledge-state";
import {
  buildWorkingMemoryDigest,
  type WorkingMemoryDigest,
} from "@/lib/services/working-memory-builder";
import {
  buildPredictiveCurve,
  buildSkipCurve,
  projectedReadinessDelta,
} from "@/lib/services/predictive-readiness";
import { buildReasoningChain } from "@/lib/services/reasoning-chain";
import { buildSessionStages } from "@/lib/services/session-stages-builder";
import type { AgentTrace } from "@/lib/agents/types";
import type {
  HeroAction,
  HeroActionKind,
  NextClassAnchor,
  ReasoningChain,
  PredictiveCurve,
  CounterfactualProjection,
  EmotionalTonePreference,
  ConductorReasoning,
  PlanView,
  ResourceRef,
} from "@/lib/types/path";
import type { PathPlannerOutput } from "@/lib/agents/definitions/path-planner";
import type { UpcomingClass } from "@/lib/services/upcoming-class";

export type IntelligenceResult = {
  /// The action Coach picked. Tactician's pick today; Coach-rewritten in P3.
  chosenAction: HeroAction;
  /// 0–2 deterministic alternatives the student can swap to.
  alternatives: HeroAction[];
  /// Bulleted explanation for the Reasoning Drawer.
  reasoningChain: ReasoningChain;
  /// 7-day projected mastery curve for the chosen concept.
  predictiveCurve: PredictiveCurve | null;
  /// "What if I skip today?" counterfactual.
  counterfactual: CounterfactualProjection | null;
  /// Source the underlying plan came from.
  source: "director-cached" | "director-fresh";
  /// Agent traces (currently just Tactician). Surfaced in the Reasoning
  /// Drawer's "Show full trace (for nerds)" toggle.
  trace: AgentTrace[];
  /// The full working-memory digest used to build this result. Useful
  /// for downstream consumers (Coach rewrite, ambient surface) and
  /// diagnostic logging.
  workingMemory: WorkingMemoryDigest;
  /// Generation time so consumers can cache aggressively.
  generatedAt: string;
  /// V1 — Atlas Conductor reasoning card, present only when the
  /// council session ran on this fresh refresh. ReasoningDrawer renders
  /// `evidenceBullets` (no agent names) instead of the synthetic rows
  /// when this is non-null. Null on cached reads + flag-off paths.
  conductorReasoning?: ConductorReasoning | null;
  /// V3 — rolling 1–5 day plan, sourced from the persisted
  /// StudyPlanRecommendation.studyPlan column. Threaded through to
  /// PathViewModel.plan for the FiveDayStrip. Null when no
  /// recommendation row exists (cold start) or the row is malformed.
  plan?: PlanView | null;
};

export type RunIntelligenceOptions = {
  studentId: string;
  courseId: string;
  universityId?: string | null;
  /// Force a fresh Tactician run, bypassing the Director's cache.
  force?: boolean;
  /// Student's emotional tone preference (Pillar 8). Used only to mark
  /// the chosen action's `copyMode`; downstream Coach-rewrite consumes it.
  emotionalTone?: EmotionalTonePreference;
};

const DEFAULT_HORIZON_DAYS = 7;

/**
 * Build the IntelligenceResult for the Path/Today hero.
 *
 * Latency budget: ~1.2s P95 (Tactician dominates). Working-memory build,
 * curve compute, and chain formatting are all <50ms each.
 */
export async function runIntelligenceLayer(
  opts: RunIntelligenceOptions,
): Promise<IntelligenceResult> {
  const { studentId, courseId, universityId, force, emotionalTone } = opts;

  // 1. Run Tactician (cached or fresh) and mine the rich working memory
  //    in parallel — neither depends on the other.
  const [planResult, workingMemory] = await Promise.all([
    getDirectorPlan({ studentId, courseId, universityId, force }),
    buildWorkingMemoryDigest({ studentId, courseId }),
  ]);

  // 2. Translate Tactician's `bestNextAction` into the new HeroAction shape.
  //    Attach the deterministic next-class anchor when one exists, so the
  //    Path hero is reliably class-anchored even if the Tactician's LLM
  //    skips referencing the lesson in its title/summary.
  const chosenAction = translateToHeroAction({
    plannerOutput: planResult.payload,
    workingMemory,
    copyMode: pickCopyMode({ workingMemory, emotionalTone }),
    upcomingClass: planResult.upcomingClass,
  });

  // 3. Generate 0–2 deterministic alternatives. Once Tactician returns
  //    a real 3-candidate array (P2e), this returns those instead.
  const alternatives = generateDeterministicAlternatives({
    chosen: chosenAction,
    workingMemory,
  });

  // 4. Build the reasoning chain from the trace + WM signals.
  const reasoningChain = buildReasoningChain({
    chosen: chosenAction,
    traces: planResult.trace ? [planResult.trace] : [],
    workingMemory,
  });

  // 5. Build the predictive curve for the chosen concept (and the
  //    counterfactual "skip today" projection beside it).
  const { predictiveCurve, counterfactual } = await buildCurvesForChosen({
    chosen: chosenAction,
    studentId,
    courseId,
    workingMemory,
  });

  // V1 — pull the council's reasoning card forward when present so
  // PathViewModel can hand it to the ReasoningDrawer.
  //
  // V2 — also forward the validated grounded `resources` from the
  // recommendation row (already validated for course + studentUse +
  // READY status by runCouncilSession). Empty array when Curator
  // skipped/failed; the drawer hides the "Refer back to" rail in that
  // case.
  //
  // V2.1 — when the underlying plan is a CACHED read (no fresh council
  // synthesis ran on this request), `planResult.conductorOutput` is
  // undefined by design. Hydrate `conductorReasoning` from the latest
  // persisted StudyPlanRecommendation row instead of returning null.
  // This eliminates the V1-shipping leak where the synthetic
  // ReasoningChain (with agent names) was the only fallback on cached
  // page loads. The persisted reasoningCard was lint-checked at write
  // time, so it's guaranteed free of banned tokens.
  const conductorReasoning: ConductorReasoning | null = planResult.conductorOutput
    ? {
        whyThis: planResult.conductorOutput.reasoningCard.whyThis,
        evidenceBullets:
          planResult.conductorOutput.reasoningCard.evidenceBullets,
        studentSafeExplanation:
          planResult.conductorOutput.reasoningCard.studentSafeExplanation,
        resources: planResult.resources ?? [],
      }
    : await loadCachedConductorReasoning({ studentId, courseId });

  // V3 — rolling plan. Same dual-source pattern as conductorReasoning:
  // pull from the fresh conductor output when available, otherwise
  // hydrate from the cached StudyPlanRecommendation row. The Conductor's
  // lint guarantees no banned-token leakage in `dayLabel` or `focus` at
  // write time, so we surface the row contents verbatim.
  const plan: PlanView | null = planResult.conductorOutput
    ? sanitizePlanView(planResult.conductorOutput.studyPlan)
    : await loadCachedPlanView({ studentId, courseId });

  return {
    chosenAction,
    alternatives,
    reasoningChain,
    predictiveCurve,
    counterfactual,
    source: planResult.source,
    trace: planResult.trace ? [planResult.trace] : [],
    workingMemory,
    generatedAt: planResult.generatedAt,
    conductorReasoning,
    plan,
  };
}

// ─── Tactician → HeroAction translator ──────────────────────────

function translateToHeroAction(args: {
  plannerOutput: PathPlannerOutput;
  workingMemory: WorkingMemoryDigest;
  copyMode: HeroAction["copyMode"];
  upcomingClass: UpcomingClass | null;
}): HeroAction {
  const action = args.plannerOutput.bestNextAction;
  const conceptName = pickConceptName({
    conceptId: action.conceptId,
    plannerOutput: args.plannerOutput,
  });

  // Tactician's `confidence` lives at `bestNextAction.why.evidence.confidencePct`
  // in 0–100; normalize to 0–1.
  const confidence = clamp01(action.why.evidence.confidencePct / 100);

  const anchor: NextClassAnchor | undefined = args.upcomingClass
    ? {
        kind: "next_class",
        lessonId: args.upcomingClass.lessonId,
        lessonTitle: args.upcomingClass.title,
        whenLabel: args.upcomingClass.whenLabel,
        lessonKind: args.upcomingClass.kind,
      }
    : undefined;

  const estimatedMinutes = action.estimatedMinutes;
  const questionCount = estimateQuestionCount(estimatedMinutes);
  const { stages, endpointText } = buildSessionStages({
    action: {
      conceptId: action.conceptId ?? undefined,
      conceptName,
      estimatedMinutes,
      questionCount,
    },
    upcomingClass: args.upcomingClass,
  });

  return {
    id: stableActionId(action),
    kind: mapKindToHeroKind(action.kind),
    conceptId: action.conceptId ?? undefined,
    conceptName,
    topicName: undefined,
    estimatedMinutes,
    questionCount,
    actionText: action.title,
    bodyText: action.why.summary,
    copyMode: args.copyMode,
    confidence,
    anchor,
    stages,
    endpointText,
  };
}

function mapKindToHeroKind(k: PathPlannerOutput["bestNextAction"]["kind"]): HeroActionKind {
  switch (k) {
    case "session":
      return "practice_concept";
    case "review":
      return "review_spaced";
    case "mission":
      return "practice_concept";
    default:
      return "practice_concept";
  }
}

function pickConceptName(args: {
  conceptId: string | null;
  plannerOutput: PathPlannerOutput;
}): string | undefined {
  if (!args.conceptId) return undefined;
  const node = args.plannerOutput.mountainNodes.find(
    (n) => n.id === args.conceptId,
  );
  return node?.name;
}

function stableActionId(action: PathPlannerOutput["bestNextAction"]): string {
  // Deterministic id so Reasoning Drawer can match across renders.
  // Includes kind + conceptId + estimatedMinutes so a fresh Tactician
  // run that picks a different concept produces a new id.
  return `${action.kind}:${action.conceptId ?? "none"}:${action.estimatedMinutes}`;
}

function estimateQuestionCount(estimatedMinutes: number): number {
  // 25-min session → ~9 graded questions across 5 blocks (plan §4).
  // Linear-scale to other lengths, clamped to a sane range.
  const target = Math.round((estimatedMinutes / 25) * 9);
  return Math.max(3, Math.min(20, target));
}

// ─── Deterministic alternatives ─────────────────────────────────

/**
 * Generate up to 2 alternative HeroActions the student can swap to.
 *
 * - Alternative #1: a *shorter* version of the chosen action — same
 *   concept, ~half the time. The "I only have 10 minutes" out.
 * - Alternative #2: a *review* of a recently-touched concept (different
 *   from the chosen) — the "let me revisit something I already know"
 *   out. Skipped if no other recently-touched concept exists.
 *
 * Once Tactician's schema is extended (P2e), this gets replaced by the
 * agent's own top-3 candidates.
 */
function generateDeterministicAlternatives(args: {
  chosen: HeroAction;
  workingMemory: WorkingMemoryDigest;
}): HeroAction[] {
  const out: HeroAction[] = [];

  // Alt #1 — shorter take.
  const shorterMinutes = Math.max(5, Math.round(args.chosen.estimatedMinutes * 0.55));
  if (shorterMinutes < args.chosen.estimatedMinutes) {
    out.push({
      ...args.chosen,
      id: `${args.chosen.id}:shorter`,
      estimatedMinutes: shorterMinutes,
      questionCount: estimateQuestionCount(shorterMinutes),
      actionText: `Quick ${shorterMinutes}-minute pass on ${
        args.chosen.conceptName ?? "the same concept"
      }`,
      bodyText:
        "Same focus, half the time. Useful when the day is short and the win matters more than the depth.",
      // Confidence dips slightly; this is a tradeoff, not Tactician's pick.
      confidence: Math.max(0, args.chosen.confidence - 0.1),
    });
  }

  // Alt #2 — review a different recently-touched concept.
  const altConceptId = args.workingMemory.touchedConceptIds.find(
    (id) => id !== args.chosen.conceptId,
  );
  if (altConceptId) {
    const traj = args.workingMemory.conceptTrajectories[altConceptId];
    const masteryPct = traj ? Math.round(traj.currentMastery * 100) : null;
    out.push({
      ...args.chosen,
      id: `${args.chosen.id}:review:${altConceptId}`,
      kind: "review_spaced",
      conceptId: altConceptId,
      conceptName: undefined,
      estimatedMinutes: 12,
      questionCount: 5,
      actionText: "Quick review of something you've already touched",
      bodyText: masteryPct
        ? `Refresh a concept currently at ${masteryPct}% mastery — Atlas keeps it warm so it doesn't slip.`
        : "Refresh a concept you've worked on recently — keeps the foundation solid.",
      confidence: Math.max(0, args.chosen.confidence - 0.15),
    });
  }

  return out;
}

// ─── Predictive curves ─────────────────────────────────────────

async function buildCurvesForChosen(args: {
  chosen: HeroAction;
  studentId: string;
  courseId: string;
  workingMemory: WorkingMemoryDigest;
}): Promise<{
  predictiveCurve: PredictiveCurve | null;
  counterfactual: CounterfactualProjection | null;
}> {
  if (!args.chosen.conceptId) {
    return { predictiveCurve: null, counterfactual: null };
  }

  // Pull the per-concept BKT params + current pKnown.
  let currentMastery: number | null = null;
  try {
    const ks = await readKnowledgeState(args.studentId, args.chosen.conceptId);
    if (ks) {
      currentMastery = ks.pKnown;
    }
  } catch (err) {
    logger.warn("intelligence-layer: knowledge-state read failed", {
      conceptId: args.chosen.conceptId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Fall back to the trajectory we mined into the WM (which was a bulk
  // read — same data path, different fetch).
  if (currentMastery == null) {
    const traj = args.workingMemory.conceptTrajectories[args.chosen.conceptId];
    if (traj) currentMastery = traj.currentMastery;
  }

  // Last fallback — if we have nothing, assume default-prior pInit. This
  // means the curve renders a calm default trajectory rather than empty.
  if (currentMastery == null) currentMastery = 0.2;

  const predictiveCurve = buildPredictiveCurve({
    conceptId: args.chosen.conceptId,
    currentMastery,
    horizonDays: DEFAULT_HORIZON_DAYS,
    sessionsPerDay: 1,
  });

  const skipCurve = buildSkipCurve({
    conceptId: args.chosen.conceptId,
    currentMastery,
    horizonDays: DEFAULT_HORIZON_DAYS,
  });

  const counterfactual = buildCounterfactual({
    chosen: args.chosen,
    workingMemory: args.workingMemory,
    delta: projectedReadinessDelta({
      withPractice: predictiveCurve,
      withoutPractice: skipCurve,
    }),
  });

  return { predictiveCurve, counterfactual };
}

function buildCounterfactual(args: {
  chosen: HeroAction;
  workingMemory: WorkingMemoryDigest;
  delta: number;
}): CounterfactualProjection | null {
  const exam = args.workingMemory.nextExam;
  if (!exam) return null;
  // Calm copy — never alarmist.
  const pct = Math.round(args.delta * 100);
  const copy =
    pct <= 0
      ? `Skipping today doesn't move the needle on ${exam.title} — Atlas can pace tomorrow instead.`
      : `Skipping today drops your projected ${exam.title} readiness by ~${pct}%. Easy to recover with a 10-min session tomorrow.`;
  return {
    scenario: "skip_today",
    projectedReadinessDelta: -args.delta,
    examKeyDateId: exam.title, // we don't have the id from the WM today; refine in P2e
    copy,
  };
}

// ─── Helpers ────────────────────────────────────────────────────

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  if (x < 0) return 0;
  if (x > 1) return 1;
  return x;
}

function pickCopyMode(args: {
  workingMemory: WorkingMemoryDigest;
  emotionalTone?: EmotionalTonePreference;
}): HeroAction["copyMode"] {
  // Late night: hero of "just a 5-minute review" copy.
  const localHour = new Date().getHours();
  if (localHour >= 23 || localHour <= 4) return "late_night";

  // Returning after 2+ days off.
  const last = args.workingMemory.lastSessionAt;
  if (last) {
    const daysOff = (Date.now() - new Date(last).getTime()) / (24 * 60 * 60 * 1000);
    if (daysOff >= 2) return "returning";
  }

  // Pre-exam (next 24h).
  if (args.workingMemory.nextExam && args.workingMemory.nextExam.daysUntil <= 1) {
    return "pre_exam";
  }

  // Just finished a session (< 1h since last answer).
  if (args.workingMemory.lastAnswerAt) {
    const hoursSince =
      (Date.now() - new Date(args.workingMemory.lastAnswerAt).getTime()) /
      (60 * 60 * 1000);
    if (hoursSince < 1) return "post_session";
  }

  // Stress proxies (Pillar 8) — overwhelm signal lands in P22; until then
  // we never produce 'overwhelmed' from this layer.
  return "default";
}

// ─── V2.1 — cached conductor-reasoning hydration ─────────────────

/**
 * Load the latest active StudyPlanRecommendation for (student, course)
 * and shape its persisted reasoningCard + resources into a
 * ConductorReasoning. Used on cached path renders where
 * `getDirectorPlan` returned no `conductorOutput` — without this, the
 * drawer would fall back to the synthetic ReasoningChain (which
 * surfaces agent names) and violate the no-agent-names rule.
 *
 * The persisted reasoningCard was already lint-checked by
 * `findBannedTokenLeak` at write time, so by definition it cannot
 * contain banned tokens. No re-validation is needed here.
 *
 * Failure modes (all return null, drawer's chain fallback handles
 * the rest):
 *   - No active recommendation exists yet (cold start).
 *   - DB error (logged, swallowed).
 *   - Recommendation row is malformed (no `whyThis`).
 */
/**
 * V3 — extract the student-facing PlanView from a Conductor output's
 * `studyPlan`. Defensive: the schema guarantees the shape, but a
 * malformed row (older recommendation persisted before V3) might be
 * missing fields; the function tolerates that and returns null.
 */
export function sanitizePlanView(
  studyPlan: unknown,
): PlanView | null {
  if (!studyPlan || typeof studyPlan !== "object") return null;
  const sp = studyPlan as {
    days?: unknown;
    capstoneEvent?: unknown;
  };
  if (!Array.isArray(sp.days) || sp.days.length === 0) return null;
  const days: PlanView["days"] = [];
  for (const d of sp.days) {
    if (!d || typeof d !== "object") continue;
    const day = d as {
      dayLabel?: unknown;
      dateIso?: unknown;
      focus?: unknown;
      estimatedMinutes?: unknown;
    };
    if (
      typeof day.dayLabel !== "string" ||
      typeof day.dateIso !== "string" ||
      typeof day.focus !== "string" ||
      typeof day.estimatedMinutes !== "number"
    ) {
      continue;
    }
    days.push({
      dayLabel: day.dayLabel,
      dateIso: day.dateIso,
      focus: day.focus,
      estimatedMinutes: day.estimatedMinutes,
    });
  }
  if (days.length === 0) return null;
  return {
    capstoneEvent:
      typeof sp.capstoneEvent === "string" ? sp.capstoneEvent : null,
    days,
  };
}

/**
 * V3 — cached PlanView load. Mirrors loadCachedConductorReasoning's
 * pattern (latest active row, soft-fail). Used on cached page renders
 * where `getDirectorPlan` returned no fresh `conductorOutput`. Returns
 * null when no row exists, the row is malformed, or the DB errors —
 * the FiveDayStrip then hides itself.
 */
export async function loadCachedPlanView(opts: {
  studentId: string;
  courseId: string;
}): Promise<PlanView | null> {
  try {
    const rec = await db.studyPlanRecommendation.findFirst({
      where: {
        studentId: opts.studentId,
        courseId: opts.courseId,
        status: { in: ["active", "started"] },
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
      select: { studyPlan: true },
    });
    if (!rec) return null;
    return sanitizePlanView(rec.studyPlan);
  } catch (err) {
    logger.warn("intelligence-layer: cached plan view load failed", {
      studentId: opts.studentId,
      courseId: opts.courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

export async function loadCachedConductorReasoning(opts: {
  studentId: string;
  courseId: string;
}): Promise<ConductorReasoning | null> {
  try {
    const rec = await db.studyPlanRecommendation.findFirst({
      where: {
        studentId: opts.studentId,
        courseId: opts.courseId,
        status: { in: ["active", "started"] },
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
      select: { reasoningCard: true, resources: true },
    });
    if (!rec) return null;
    const card = rec.reasoningCard as {
      whyThis?: string;
      evidenceBullets?: string[];
      studentSafeExplanation?: string;
    } | null;
    if (!card?.whyThis) return null;
    return {
      whyThis: card.whyThis,
      evidenceBullets: card.evidenceBullets ?? [],
      studentSafeExplanation: card.studentSafeExplanation ?? "",
      resources: (rec.resources as ResourceRef[] | null) ?? [],
    };
  } catch (err) {
    logger.warn(
      "intelligence-layer: cached conductor reasoning load failed",
      {
        studentId: opts.studentId,
        courseId: opts.courseId,
        error: err instanceof Error ? err.message : String(err),
      },
    );
    return null;
  }
}
