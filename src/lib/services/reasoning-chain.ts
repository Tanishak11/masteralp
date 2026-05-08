/**
 * Reasoning chain — formats AgentTrace and signal sources into the
 * bullet-list payload the Reasoning Drawer renders (plan §7.5.4).
 *
 * Every action surfaced in the Path hero is accompanied by a layered
 * reveal: which agents weighed in, and what each one contributed. This
 * file is the *deterministic* mapping from the orchestration trace to
 * the user-facing rows. No agent calls happen here — this is a
 * presentation-layer service.
 *
 * Pure-ish: reads from the supplied trace + working-memory snapshot.
 * No DB, no logger.
 */

import type { AgentTrace } from "@/lib/agents/types";
import type {
  ReasoningChain,
  ReasoningRow,
  HeroAction,
} from "@/lib/types/path";
import type { WorkingMemoryDigest } from "@/lib/services/working-memory-builder";

/**
 * Display names for each agent so the drawer doesn't render raw IDs.
 * Add a row here when a new agent gains user-visible reasoning.
 */
const AGENT_DISPLAY_NAMES: Record<string, string> = {
  tactician: "Tactician",
  strategist: "Strategist",
  diagnostician: "Diagnostician",
  pedagogue: "Pedagogue",
  curator: "Curator",
  coach: "Coach",
  examiner: "Examiner",
  critic: "Critic",
  verifier: "Verifier",
  "open-response-grader": "Open-Response Grader",
  "class-strategist": "Class Strategist",
  "lecture-copilot": "Lecture Copilot",
  "synthetic-peer": "Synthetic Peer",
  "meta-prompter": "Meta-Prompter",
  reflection: "Reflection",
};

export function displayNameForAgent(agentId: string): string {
  return AGENT_DISPLAY_NAMES[agentId] ?? toTitleCase(agentId);
}

function toTitleCase(s: string): string {
  return s
    .split(/[-_]/)
    .map((w) => (w.length === 0 ? w : w[0]!.toUpperCase() + w.slice(1)))
    .join(" ");
}

// ─── Build the chain ─────────────────────────────────────────────

/**
 * Assemble the reasoning chain shown under "Why this ›".
 *
 * Inputs:
 * - chosen: the HeroAction Coach picked.
 * - traces: every AgentTrace gathered during the orchestration. The
 *   intelligence-layer hands these in order: Tactician first, then any
 *   Verifier scoring runs, then Coach.
 * - wm: the working-memory digest. We mine it for additional bullets
 *   that don't have an agent trace (e.g., "Midterm 2 in 5 days") so
 *   the drawer reads as a real explanation, not just "Tactician said so."
 *
 * Output ordering: most-decisive signals first, ending with Verifier's
 * approval line. Coach's tone hint (if any) is folded into the summary.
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

  // 2. Recent misconception detection (if any).
  const misconceptionRow = mineMisconceptionRow(args.workingMemory);
  if (misconceptionRow) rows.push(misconceptionRow);

  // 3. Curator material reference (if any concept-linked materials).
  const materialRow = mineMaterialRow(args.workingMemory, args.chosen);
  if (materialRow) rows.push(materialRow);

  // 4. Coach tone read.
  const coachRow = mineCoachRow(args.workingMemory);
  if (coachRow) rows.push(coachRow);

  // 5. Strategist deadline pressure (exam in N days).
  const strategistRow = mineStrategistRow(args.workingMemory);
  if (strategistRow) rows.push(strategistRow);

  // 6. Cohort signal (opt-in; only added if non-null).
  const cohortRow = mineCohortRow(args.workingMemory);
  if (cohortRow) rows.push(cohortRow);

  // 7. Verifier approval — always last, gives a nice "approved · 0.89"
  // closing line if any verifier trace exists.
  const verifierRow = mineVerifierRow(args.traces);
  if (verifierRow) rows.push(verifierRow);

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
  return `Tactician picked ${conceptLabel}`;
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
    agentDisplayName: displayNameForAgent("diagnostician"),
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
    agentDisplayName: displayNameForAgent("diagnostician"),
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
    agentDisplayName: displayNameForAgent("curator"),
    signal: `${top.title} ready to serve`,
    source: top.kindLabel,
  };
}

function mineCoachRow(wm: WorkingMemoryDigest): ReasoningRow | null {
  if (!wm.coachLastTone) return null;
  return {
    agentId: "coach",
    agentDisplayName: displayNameForAgent("coach"),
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
    agentDisplayName: displayNameForAgent("strategist"),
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
    agentDisplayName: displayNameForAgent("class-strategist"),
    signal: wm.cohortSignal.headline,
    source: wm.cohortSignal.source,
  };
}

function mineVerifierRow(traces: AgentTrace[]): ReasoningRow | null {
  // Pick the last verifier trace (the one that cleared the chosen pick).
  const verifierTrace = [...traces].reverse().find((t) => t.agentId === "verifier");
  if (!verifierTrace) return null;
  return {
    agentId: "verifier",
    agentDisplayName: displayNameForAgent("verifier"),
    signal: "Approved",
    source: "second-look",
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
