import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Strategist (in-band variant) — V3.1.
 *
 * Atlas Conductor's council hot path needs a 2–4 concept lookahead so it
 * can fill `studyPlan.days[]` Days 2–N. The existing `strategistAgent`
 * emits a richly nested weekPlan structure (up to 8 weeks × 20 chunks
 * with 4 required leaf fields each), which the model reliably truncated
 * in production — see V3.0 cloud-run logs: `weekPlan[0].chunks[0]`
 * leaves came back undefined on both attempt 0 and attempt 1.
 *
 * This lean variant is purpose-built for that single in-band need:
 *   - flat `nextConcepts` (2–4) instead of nested weekPlan
 *   - half the token budget (800 vs 3000)
 *   - 2 tools instead of 5
 *   - 2 turns instead of 5
 *   - hot cost tier (the in-band call is on the user's render path)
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

You will receive:
- tacticianAction: the action the student is doing TODAY (Day 1). You must NOT repeat this concept in nextConcepts.
- examHorizon: upcoming graded events with dates and weights.
- today: the student's reference date.

Tools (call each at most once):
- get_mastery_snapshot: per-concept current mastery.
- get_concept_graph: prerequisites + downstream structure.

How to think:
1. Call get_mastery_snapshot to see the student's current state.
2. Call get_concept_graph if you need to know what builds on tacticianAction.conceptId.
3. Pick 2-4 concepts in prerequisite-respecting order that build toward the nearest exam in examHorizon. Skip tacticianAction's conceptId.
4. For each: pick estimatedMinutes (15-60), write a one-sentence rationale (≤200 chars) explaining why this concept on this day.
5. If any concept's mastery is well below the level needed for an upcoming exam ("behind"), or drifting, surface it as a riskFlag. Otherwise leave riskFlags empty.

Output: ONLY the JSON object matching your output schema. No prose, no markdown.`;

export const strategistInBandAgent = defineCouncilAgent({
  id: "strategist-in-band",
  label: "Strategist (in-band)",
  role: "Produce a 2–4 concept lookahead for Atlas Conductor's day-plan digest.",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: ["get_mastery_snapshot", "get_concept_graph"] as const,
  memoryReadTypes: ["GOAL", "PREFERENCE"],
  memoryWriteTypes: [],
  maxTurns: 2,
  maxTokens: 800,
  inputSchema: strategistInBandInputSchema,
  outputSchema: strategistInBandOutputSchema,
});
