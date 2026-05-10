/**
 * Reasoning chain — formats AgentTrace and signal sources into the
 * bullet-list payload the Reasoning Drawer renders (plan §7.5.4).
 *
 * Every action surfaced in the Path hero is accompanied by a layered
 * reveal: what kind of signal weighed in, and what it said. This file
 * is the *deterministic* mapping from the orchestration trace to the
 * user-facing rows. No agent calls happen here — this is a
 * presentation-layer service.
 *
 * Pure-ish: reads from the supplied trace + working-memory snapshot.
 * No DB, no logger.
 *
 * V2.1 — student-facing labels are CATEGORIES of signal (Mastery,
 * Pattern, Material, Tone, Coming up, Cohort), NEVER agent names.
 * Atlas is the only voice the student hears. Agent IDs survive on each
 * row's `agentId` field for nerd-mode (`AgentTraceJSON` reads the raw
 * trace, not the chain) and as React keys, but are no longer surfaced
 * via `agentDisplayName`. The Verifier "approved" row is dropped
 * entirely — it's an internal signal, not user-facing.
 */

import type { AgentTrace } from "@/lib/agents/types";
import type {
  ReasoningChain,
  ReasoningRow,
  HeroAction,
} from "@/lib/types/path";
import type { WorkingMemoryDigest } from "@/lib/services/working-memory-builder";

// ─── Build the chain ─────────────────────────────────────────────

/**
 * Assemble the reasoning chain shown under "Why this ›".
 *
 * V2.1 — this is the COLD-START fallback, only rendered when no
 * persisted StudyPlanRecommendation exists for the (student, course)
 * pair. The default path on every page load now hydrates
 * `conductorReasoning` from the persisted recommendation row (see
 * `loadCachedConductorReasoning` in intelligence-layer.ts), giving
 * the lint-checked, no-agent-names student-facing surface.
 *
 * Inputs:
 * - chosen: the HeroAction Coach picked.
 * - traces: every AgentTrace gathered during the orchestration. Held
 *   for parity with the legacy callers; not currently mined for rows
 *   (the verifier-approval row that used `traces` was dropped in
 *   V2.1 to keep the chain free of agent identities).
 * - wm: the working-memory digest. We mine it for category-labeled
 *   bullets (Mastery / Pattern / Material / Tone / Coming up / Cohort)
 *   so the drawer reads as a real explanation without naming any
 *   agent.
 */
export function buildReasoningChain(args: {
  chosen: HeroAction;
  traces: AgentTrace[];
  workingMemory: WorkingMemoryDigest;
}): ReasoningChain {
  const rows: ReasoningRow[] = [];

  // 1. Mastery / accuracy — the strongest "why now" signal.
  const masteryRow = mineMasteryRow(args.workingMemory, args.chosen);
  if (masteryRow) rows.push(masteryRow);

  // 2. Recent misconception / pattern detection (if any).
  const misconceptionRow = mineMisconceptionRow(args.workingMemory);
  if (misconceptionRow) rows.push(misconceptionRow);

  // 3. Material reference (if any concept-linked materials).
  const materialRow = mineMaterialRow(args.workingMemory, args.chosen);
  if (materialRow) rows.push(materialRow);

  // 4. Tone read.
  const coachRow = mineCoachRow(args.workingMemory);
  if (coachRow) rows.push(coachRow);

  // 5. Deadline pressure (exam in N days).
  const strategistRow = mineStrategistRow(args.workingMemory);
  if (strategistRow) rows.push(strategistRow);

  // 6. Cohort signal (opt-in; only added if non-null).
  const cohortRow = mineCohortRow(args.workingMemory);
  if (cohortRow) rows.push(cohortRow);

  // V2.1 — Verifier "approval" row removed from student-facing chain
  // output. It's an internal signal; surfacing "Verifier approved" to
  // students leaks an agent identity for no pedagogical benefit. The
  // raw verifier trace is still visible in nerd-mode via
  // `AgentTraceJSON`, which reads `vm.trace[]` directly.
  // (Was: rows.push(mineVerifierRow(args.traces)))

  return {
    summary: buildSummary(args.chosen),
    rows,
  };
}

function buildSummary(action: HeroAction): string {
  const conceptLabel =
    action.conceptName?.trim() ||
    action.topicName?.trim() ||
    "your next concept";
  return `Atlas picked ${conceptLabel}`;
}

// ─── Per-row miners ──────────────────────────────────────────────

function mineMasteryRow(
  wm: WorkingMemoryDigest,
  chosen: HeroAction,
): ReasoningRow | null {
  if (!chosen.conceptId) return null;
  const traj = wm.conceptTrajectories[chosen.conceptId];
  if (!traj) return null;
  const pct = Math.round(traj.currentMastery * 100);
  const trendLabel =
    traj.trend === "improving"
      ? "improving"
      : traj.trend === "declining"
        ? "declining"
        : "plateauing";
  return {
    agentId: "diagnostician",
    agentDisplayName: "Mastery",
    signal: `BKT posterior at ${pct}% and ${trendLabel}`,
    source: "get_knowledge_state",
    confidence: traj.confidence,
  };
}

function mineMisconceptionRow(wm: WorkingMemoryDigest): ReasoningRow | null {
  const top = wm.recentMisconceptions[0];
  if (!top) return null;
  return {
    agentId: "diagnostician",
    agentDisplayName: "Pattern",
    signal: top.shortText,
    source:
      top.detectedAt
        ? `detected ${humanRelativeTime(top.detectedAt)}`
        : undefined,
    confidence: top.confidence,
  };
}

function mineMaterialRow(
  wm: WorkingMemoryDigest,
  chosen: HeroAction,
): ReasoningRow | null {
  if (!chosen.conceptId) return null;
  const m = wm.linkedMaterials[chosen.conceptId];
  if (!m || m.length === 0) return null;
  const top = m[0]!;
  return {
    agentId: "curator",
    agentDisplayName: "Material",
    signal: `${top.title} ready to serve`,
    source: top.kindLabel,
  };
}

function mineCoachRow(wm: WorkingMemoryDigest): ReasoningRow | null {
  if (!wm.coachLastTone) return null;
  return {
    agentId: "coach",
    agentDisplayName: "Tone",
    signal: `Tone: ${wm.coachLastTone}${
      wm.coachLastDensityHint ? ` · density ${wm.coachLastDensityHint}` : ""
    }`,
    source: "previous tick",
  };
}

function mineStrategistRow(wm: WorkingMemoryDigest): ReasoningRow | null {
  if (!wm.nextExam) return null;
  const days = wm.nextExam.daysUntil;
  const weight =
    wm.nextExam.weight !== undefined
      ? `weighted ${Math.round(wm.nextExam.weight * 100)}%`
      : null;
  return {
    agentId: "strategist",
    agentDisplayName: "Coming up",
    signal: `${wm.nextExam.title} in ${days} day${days === 1 ? "" : "s"}${
      weight ? `, ${weight}` : ""
    }`,
    source: "syllabus key dates",
  };
}

function mineCohortRow(wm: WorkingMemoryDigest): ReasoningRow | null {
  if (!wm.cohortSignal) return null;
  return {
    agentId: "class-strategist",
    agentDisplayName: "Cohort",
    signal: wm.cohortSignal.headline,
    source: wm.cohortSignal.source,
  };
}

// ─── Time helpers ─────────────────────────────────────────────

function humanRelativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "recently";
  const now = Date.now();
  const minutes = Math.round((now - then) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return `${days}d ago`;
  const weeks = Math.round(days / 7);
  return `${weeks}w ago`;
}
