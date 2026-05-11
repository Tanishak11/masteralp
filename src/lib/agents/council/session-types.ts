import type { z } from "zod/v4";
import type { AgentTrace } from "../types";
import type { DiagnosticianOutput } from "../definitions/council/diagnostician";
import type { CuratorOutput } from "../definitions/council/curator";
import type { StrategistInBandOutput } from "../definitions/council/strategist-in-band";
import type { PathPlannerOutput } from "../definitions/path-planner";
import type { AtlasConductorOutput } from "../definitions/atlas-conductor";
import type { ResourceRef } from "@/lib/types/path";

/**
 * Council Session — V1 typed transcript.
 *
 * Specialist agents collaborate by writing typed briefs into this object;
 * Atlas Conductor reads it and synthesizes the final student-facing
 * payload. Agents do NOT free-form chat with each other — they each
 * produce a structured contribution, and the Conductor narrates over
 * them.
 *
 * V1 contributors: Diagnostician (optional, fires only when triggered)
 * and Tactician (always). Curator/Strategist/Coach/Verifier are V2+ —
 * the union below reserves slots so adding them later doesn't require a
 * type migration.
 *
 * Persisted to the CouncilSession table (see prisma/schema.prisma) as
 * a JSON column. The shape here is the authoritative TypeScript view;
 * the DB stores it verbatim.
 */

/**
 * One agent's contribution to the council. Generic over the agent's
 * output schema so the typed-output stays accessible for /ops replay
 * and future synthesis logic without losing type information.
 */
export type CouncilContribution<
  TAgent extends CouncilAgentId = CouncilAgentId,
  TOutput = unknown,
> = {
  agentId: TAgent;
  agentDisplayName: string;
  /// One-line digest the Conductor narrates from. ≤200 chars enforced
  /// via Zod on Conductor's input — this matches.
  brief: string;
  /// 0..1 confidence the contributing agent assigns to its brief. The
  /// Conductor must not claim more certainty than this.
  confidence: number;
  /// Full typed agent output, kept for /ops replay and future
  /// downstream logic. Never sent to the Conductor as a model input —
  /// the brief above is what the Conductor reads.
  output: TOutput;
  durationMs: number;
  trace: AgentTrace;
};

/**
 * Stable agent-id union. Adding a new contributor: extend this list
 * AND extend the Conductor input schema's enum AND the Conductor
 * output schema's `attributions[].agentId` enum. Three places, on
 * purpose — keeps the Conductor's prompt-space stable.
 */
export type CouncilAgentId =
  | "diagnostician"
  | "tactician"
  | "curator"
  | "strategist"
  | "coach"
  | "verifier"
  | "pedagogue";

/**
 * V1-typed contribution union. Tactician always present; Diagnostician
 * optional. V2 adds Curator. V3 adds Strategist (V3.1 swaps the in-band
 * variant in — the persisted output shape is the lean
 * StrategistInBandOutput, not the full StrategistOutput). Coach /
 * Verifier / Pedagogue remain reserved slots for future phases.
 */
export type AnyCouncilContribution =
  | CouncilContribution<"diagnostician", DiagnosticianOutput>
  | CouncilContribution<"tactician", PathPlannerOutput>
  | CouncilContribution<"curator", CuratorOutput>
  | CouncilContribution<"strategist", StrategistInBandOutput>
  | CouncilContribution<"coach", unknown>
  | CouncilContribution<"verifier", unknown>
  | CouncilContribution<"pedagogue", unknown>;

/**
 * Typed view of a persisted CouncilSession row. The Prisma model
 * stores `contributions` and `conductorOutput` as Json; this is the
 * shape we cast them back to when reading.
 */
export type CouncilSession = {
  id: string;
  studentId: string;
  courseId: string;
  /// V1: always "path-hero".
  surface: "path-hero" | "in-session" | "today";
  contributions: AnyCouncilContribution[];
  conductorOutput: AtlasConductorOutput;
  costUsd: number;
  durationMs: number;
  agentsCalled: string[];
  createdAt: string;
};

/**
 * Result returned by `runCouncilSession`. Mirrors the Prisma row plus
 * the recommendation id so the API layer can hand the student a single
 * lookup id without re-querying.
 */
export type CouncilSessionResult = {
  sessionId: string;
  recommendationId: string;
  conductorOutput: AtlasConductorOutput;
  contributions: AnyCouncilContribution[];
  costUsd: number;
  durationMs: number;
  /// V2 — validated grounded resources persisted on the recommendation
  /// row (`StudyPlanRecommendation.resources`). Empty when Curator
  /// skipped, failed, returned no materials, or all chunkIds failed
  /// validation. Mirrored back in the runner's DirectorPlanResult so
  /// the intelligence-layer can build `ConductorReasoning.resources`
  /// without re-querying.
  resources: ResourceRef[];
};

/**
 * Display-name lookup for the agentId enum. Mirrors
 * src/lib/services/reasoning-chain.ts so the two stay aligned.
 */
export const COUNCIL_AGENT_DISPLAY_NAMES: Record<CouncilAgentId, string> = {
  diagnostician: "Diagnostician",
  tactician: "Tactician",
  curator: "Curator",
  strategist: "Strategist",
  coach: "Coach",
  verifier: "Verifier",
  pedagogue: "Pedagogue",
};

/**
 * Tokens that must NEVER appear in student-facing fields of the
 * Conductor's output. Used by the post-output lint check in
 * runCouncilSession to reject Conductor responses that leaked agent
 * names into student-visible text.
 *
 * Case-insensitive, word-boundary-matched. Excludes "Atlas" (the brand
 * voice the Conductor speaks AS).
 */
export const STUDENT_FACING_BANNED_TOKENS: readonly string[] = [
  "diagnostician",
  "tactician",
  "curator",
  "strategist",
  "coach",
  "verifier",
  "pedagogue",
  "council",
  "synthesizer",
  "conductor",
] as const;

/**
 * Fields of AtlasConductorOutput whose values are rendered to students.
 * runCouncilSession runs the banned-token check over these — anything
 * else (e.g., `attributions`) is internal-only and may reference agents.
 */
export const STUDENT_FACING_FIELD_PATHS: ReadonlyArray<
  (out: AtlasConductorOutput) => string | null
> = [
  (o) => o.nextBestAction.title,
  (o) => o.nextBestAction.body,
  (o) => o.nextBestAction.successCriteria,
  (o) => o.reasoningCard.whyThis,
  (o) => o.reasoningCard.studentSafeExplanation,
  (o) => o.misconceptionInsight,
  (o) => o.confidenceInsight,
  (o) => o.studyPlan.days.map((d) => `${d.dayLabel} ${d.focus}`).join(" "),
  (o) =>
    o.reasoningCard.evidenceBullets.length > 0
      ? o.reasoningCard.evidenceBullets.join(" ")
      : null,
];

// Re-export Conductor types for ergonomic imports from session.ts +
// callers that only want the V1 surface.
export type { AtlasConductorOutput } from "../definitions/atlas-conductor";

// Suppress an unused-import warning when consumers only want the type
// re-exports above; the z import is referenced for downstream JSDoc.
export type _ZodNamespace = z.ZodTypeAny;
