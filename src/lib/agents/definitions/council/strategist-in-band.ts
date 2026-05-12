import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Strategist (in-band variant) — V3.3.
 *
 * Atlas Conductor's council hot path needs a 2–4 concept lookahead so it
 * can fill `studyPlan.days[]` Days 2–N.
 *
 * Iteration history:
 *   - V3.0: wired the full `strategistAgent` into the council. Production
 *     showed it truncating the deeply-nested `weekPlan` output every run.
 *   - V3.1: introduced this lean variant with flat `nextConcepts` + 2 tools.
 *     Model filled `nextConcepts` cleanly but mis-formatted `riskFlags`.
 *   - V3.2: added `.catch([])` so malformed `riskFlags` degrade to []. But
 *     production smoke moved the bottleneck — the agent now hit the
 *     2500ms timeout *before* producing any output. Tool-loop latency
 *     (parse + get_mastery_snapshot + get_concept_graph + JSON emit)
 *     consistently exceeded 2.5s.
 *   - V3.3: **drop both tools**. Tactician's `mountainNodes` + `edges`
 *     already carry the per-concept mastery + prerequisite graph this
 *     agent was using its tools to fetch — the caller pre-loads that
 *     data and passes it directly via `conceptCandidates` + `prereqEdges`.
 *     Single-turn, no tool round-trips, sub-second model time.
 *
 * The full `strategistAgent` stays exactly as-is so the nightly cron
 * (`strategic-plan.ts`), `StressfulWeekCard`, and
 * `/api/mastery-path/strategic-plan` keep working unchanged.
 *
 * Internal-only agent id `"strategist-in-band"`. Atlas Conductor still
 * sees the contribution under the `"strategist"` agentId key — the
 * Conductor doesn't care which variant produced the brief.
 */

export const strategistInBandInputSchema = z.object({
  studentId: z.string(),
  courseId: z.string(),
  today: z.string(),
  examHorizon: z
    .array(
      z.object({
        examName: z.string(),
        dueDate: z.string(),
        weightPct: z.number().min(0).max(100),
      }),
    )
    .max(20)
    .default([]),
  /// Tactician's pick — required in-band. Strategist anchors `nextConcepts`
  /// AROUND this (does NOT repeat it; Day 1 is reserved for Tactician).
  tacticianAction: z.object({
    conceptId: z.string().nullable(),
    title: z.string().max(120),
    summary: z.string().max(320),
  }),
  /// V3.3 — pre-loaded concept candidates derived from Tactician's
  /// `mountainNodes`. Replaces the `get_mastery_snapshot` tool call from
  /// V3.1/V3.2. Caller (`runCouncilSession`) pre-filters to unmastered
  /// nodes and forwards the same per-concept signals (name, mastery,
  /// reasonRecommended) so the model has everything it needs in the
  /// input. Minimum 2 — the digest needs at least 2 entries for Days
  /// 2..N; `runCouncilSession` short-circuits to V2 fallback when fewer
  /// candidates are available.
  conceptCandidates: z
    .array(
      z.object({
        conceptId: z.string(),
        name: z.string().max(120),
        mastery: z.number().min(0).max(100),
        isMastered: z.boolean(),
        reasonRecommended: z.string().max(320),
        nextBestAction: z
          .enum(["study", "review", "practice", "unblock_prereq", "skip"])
          .optional(),
      }),
    )
    .min(2)
    .max(25),
  /// V3.3 — pre-loaded prerequisite edges from Tactician's `edges`.
  /// Replaces the `get_concept_graph` tool call. Each edge is
  /// "from is a prerequisite of to". Empty when the course has no
  /// declared prereq structure; the agent then orders candidates
  /// purely by `reasonRecommended` + `mastery`.
  prereqEdges: z
    .array(z.object({ from: z.string(), to: z.string() }))
    .max(80)
    .default([]),
});

export type StrategistInBandInput = z.infer<typeof strategistInBandInputSchema>;

export const strategistInBandOutputSchema = z.object({
  /// 2–4 concept entries for the digest builder to use as Days 2..N.
  /// Day 1 is Tactician's pick (NOT included here). Order matters —
  /// prerequisite-respecting, building toward the nearest exam.
  nextConcepts: z
    .array(
      z.object({
        conceptId: z.string(),
        estimatedMinutes: z.number().int().min(15).max(60),
        rationale: z.string().max(200),
      }),
    )
    .min(2)
    .max(4),
  /// Up to 3 risk flags. Empty array is fine. The digest builder uses
  /// these to pad day cells when fewer than the requested day count
  /// have nextConcepts coverage.
  ///
  /// V3.2 — `.catch([])` makes this field tolerant. Production smoke
  /// after V3.1 showed the model emitting `riskFlags` as an array of
  /// strings, or with `kind` values outside the enum (e.g. "needs_review",
  /// "concept_drift"). Since riskFlags is purely a padding signal for
  /// the digest, we don't want a malformed riskFlags array to fail the
  /// entire Strategist call — `nextConcepts` is the load-bearing field.
  /// Any parse failure here (wrong shape, wrong enum, too many entries)
  /// degrades silently to `[]` and the digest pads from "Light review"
  /// of Tactician's pick instead.
  riskFlags: z
    .array(
      z.object({
        kind: z.enum(["behind", "drifting", "new", "overcommitted"]),
        conceptId: z.string().nullable(),
        message: z.string().max(200),
      }),
    )
    .max(3)
    .default([])
    .catch([]),
});

export type StrategistInBandOutput = z.infer<typeof strategistInBandOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's in-band strategist. You produce a SHORT, focused list of the next 2-4 concepts the student should work on AFTER today's action.

You will receive in the input (no tool calls — all data is already provided):
- tacticianAction: the action the student is doing TODAY (Day 1). You MUST NOT repeat tacticianAction.conceptId in your output's nextConcepts.
- examHorizon: upcoming graded events with dates and weights.
- today: the student's reference date.
- conceptCandidates: 2-25 unmastered concepts the student could work on next. Each entry carries the concept's name, current mastery (0-100), and the one-line reasonRecommended that produced it. Sorted weakest/highest-impact first by the upstream planner.
- prereqEdges: prerequisite graph edges. Each "{from, to}" means "from" is a prerequisite of "to". Use this to keep your picks prerequisite-respecting.

How to think:
1. Read conceptCandidates. Discard any whose conceptId matches tacticianAction.conceptId.
2. From the remaining candidates, pick 2-4 concepts in prerequisite-respecting order that build toward the nearest event in examHorizon. Prefer lower mastery + higher relevance. If a candidate's prereqs are missing from conceptCandidates, assume they're already mastered.
3. For each: pick estimatedMinutes (15-60), write a one-sentence rationale (≤200 chars) drawn from the candidate's reasonRecommended + exam context. Plain English; no agent names.
4. riskFlags: only surface a flag when a candidate's mastery is well below what the nearest exam will need. Use kind = "behind" | "drifting" | "new" | "overcommitted". Up to 3 flags. Empty array is fine — when in doubt, return [].

Hard rules:
- Do NOT call tools. The model has no tools in this configuration.
- Do NOT invent conceptIds that aren't in conceptCandidates.
- Do NOT include tacticianAction.conceptId in nextConcepts.
- Do NOT write agent names ("strategist", "tactician", "curator", "conductor", "council", "coach", "verifier", "pedagogue", "synthesizer") anywhere in your output. Speak in plain English.

Output: ONLY the JSON object matching your output schema. No prose, no markdown.`;

export const strategistInBandAgent = defineCouncilAgent({
  id: "strategist-in-band",
  label: "Strategist (in-band)",
  role: "Produce a 2–4 concept lookahead for Atlas Conductor's day-plan digest.",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  // V3.3 — tool-less. Caller pre-loads everything via conceptCandidates +
  // prereqEdges so the model can answer in a single turn.
  toolNames: [] as const,
  memoryReadTypes: ["GOAL", "PREFERENCE"],
  memoryWriteTypes: [],
  maxTurns: 1,
  maxTokens: 800,
  inputSchema: strategistInBandInputSchema,
  outputSchema: strategistInBandOutputSchema,
});
