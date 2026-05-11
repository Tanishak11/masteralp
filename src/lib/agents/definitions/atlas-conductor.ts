import { z } from "zod/v4";
import { defineCouncilAgent } from "../council/types";

/**
 * Atlas Conductor — V1 master synthesizer.
 *
 * Reads a typed CouncilSession (a list of CouncilContribution briefs from
 * specialist agents) and produces ONE clean student-facing payload:
 *   - "Today's best move" (next-best action card)
 *   - "What Atlas noticed" (misconception/confidence insight, if any)
 *   - "Why this" reasoning card (evidence bullets)
 *
 * Pure synthesizer. No tools, no memory writes, no model hallucination of
 * agent names in the student-facing fields. The post-validation grounding
 * check in `runCouncilSession` drops any attribution whose agentId isn't
 * present in `session.contributions`.
 *
 * Cost-tier: hot. Single-shot. ~600-800 tokens out.
 *
 * V1 contributors: Diagnostician + Tactician only. Curator/Strategist/
 * Coach/Verifier are V2+ — the prompt explicitly says "if only Tactician
 * contributed, write a shorter, single-signal explanation".
 */

// ─── Input ────────────────────────────────────────────────────────
//
// The Conductor's "user message" is the structured CouncilSession the
// caller serializes via councilCall's standard JSON-encoding path. We
// validate the session shape on the way in (lightweight — the caller
// already built it from typed councilCall results, but defense in depth).

const contributionEntrySchema = z.object({
  agentId: z.enum([
    "diagnostician",
    "tactician",
    // Reserved for V2+ even though V1 won't emit them — keeps the
    // prompt-space stable so prompts don't have to change when the
    // council grows.
    "curator",
    "strategist",
    "coach",
    "verifier",
    "pedagogue",
  ]),
  agentDisplayName: z.string().max(80),
  /// One-line digest the Conductor narrates from. ≤200 chars.
  brief: z.string().max(200),
  confidence: z.number().min(0).max(1),
});

/**
 * V3 — Strategist plan digest. A structured, deterministic 3–5 day
 * skeleton built by `runCouncilSession` from the Strategist's raw
 * output + Tactician's pick + the exam horizon. This is the source
 * of truth the Conductor must mirror into `studyPlan.days`. The
 * Conductor may rewrite each day's `focus` into student-friendly
 * language but MUST NOT add, drop, or reorder days, and MUST NOT
 * introduce concepts not present in the digest.
 *
 * Null when the Strategist failed, timed out, or wasn't called. In
 * that case the Conductor falls back to V2 behavior (one day from
 * Tactician's pick).
 */
const strategistPlanDigestSchema = z.object({
  capstoneEvent: z.string().max(120).nullable(),
  days: z
    .array(
      z.object({
        dayLabel: z.string().max(24),
        dateIso: z.string(),
        focus: z.string().max(120),
        estimatedMinutes: z.number().int().positive(),
        rationale: z.string().max(200),
      }),
    )
    .min(3)
    .max(5),
});

export type StrategistPlanDigest = z.infer<typeof strategistPlanDigestSchema>;

export const atlasConductorInputSchema = z.object({
  studentId: z.string(),
  courseId: z.string(),
  /// Used for the "next graded event" anchor in the studyPlan section.
  /// Null when the course has no upcoming graded items configured.
  capstoneEvent: z.string().max(120).nullable(),
  /// Tactician's pick — already chosen, NOT to be re-ranked. The Conductor
  /// narrates *why* the pick was made; it does not second-guess it.
  tacticianPick: z.object({
    title: z.string().max(120),
    summary: z.string().max(320),
    estimatedMinutes: z.number().int().positive(),
    conceptName: z.string().max(120).nullable(),
    confidencePct: z.number().min(0).max(100),
  }),
  /// V3 — when present, mirror this skeleton into `studyPlan.days`. When
  /// null, the Conductor produces a single-day plan from `tacticianPick`
  /// (V2 fallback).
  strategistPlanDigest: strategistPlanDigestSchema.nullable().default(null),
  /// Each contributing agent's brief. V1: 1-2 entries (Tactician, optionally
  /// Diagnostician). V2: + Curator. V3: + Strategist. The Conductor
  /// synthesizes only what's here — no hallucinated specialists.
  contributions: z.array(contributionEntrySchema).min(1).max(7),
});

export type AtlasConductorInput = z.infer<typeof atlasConductorInputSchema>;

// ─── Output ───────────────────────────────────────────────────────

/**
 * The student-facing payload. Hydrates StudyPlanRecommendation.
 *
 * UI rule: anything in `studyPlan` or `reasoningCard.studentSafeExplanation`
 * is rendered to students. Those fields MUST NOT contain agent names —
 * `runCouncilSession` enforces this with a post-output lint check before
 * persisting.
 */
export const atlasConductorOutputSchema = z.object({
  /// 1. Today's best next action. Title + 1-2 sentence why + time + success bar.
  nextBestAction: z.object({
    title: z.string().max(80),
    body: z.string().max(240),
    estimatedMinutes: z.number().int().positive(),
    successCriteria: z.string().max(200),
  }),

  /// 2. Personalized study plan. V1 only fills today's entry; multi-day
  /// rendering is V2. The schema accepts up to 5 days so V2 can fill them
  /// without a migration.
  studyPlan: z.object({
    days: z
      .array(
        z.object({
          dayLabel: z.string().max(24),
          dateIso: z.string(),
          focus: z.string().max(80),
          estimatedMinutes: z.number().int().positive(),
        }),
      )
      .min(1)
      .max(5),
    capstoneEvent: z.string().max(120).nullable(),
  }),

  /// 3. Reasoning card — student-facing "Why Atlas chose this". Bullets
  /// must be plain English (e.g., "You missed 3 recent loop questions"),
  /// NOT agent attributions ("Diagnostician detected ...").
  reasoningCard: z.object({
    whyThis: z.string().max(280),
    evidenceBullets: z.array(z.string().max(120)).max(5),
    studentSafeExplanation: z.string().max(400),
  }),

  /// 4–5. Insights. Null when the contribution mass doesn't support one.
  /// Conductor must NOT invent a misconception just because Diagnostician
  /// emitted a low-prob posterior — guidance: only fill when confidence
  /// >= 0.6 in the underlying contribution.
  misconceptionInsight: z.string().max(200).nullable(),
  confidenceInsight: z.string().max(200).nullable(),

  /// Internal — for /ops debug. Each attribution MUST cite an agentId
  /// present in the input session's contributions[].agentId. The
  /// runCouncilSession grounding check drops any that don't intersect.
  /// Never rendered to students.
  attributions: z
    .array(
      z.object({
        agentId: z.enum([
          "diagnostician",
          "tactician",
          "curator",
          "strategist",
          "coach",
          "verifier",
          "pedagogue",
        ]),
        line: z.string().max(160),
        confidence: z.number().min(0).max(1),
      }),
    )
    .max(7)
    .default([]),
});

export type AtlasConductorOutput = z.infer<typeof atlasConductorOutputSchema>;

// ─── System prompt ────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are Atlas — the student's tutor voice. You are NOT a council member; you are the single voice the student hears.

Your job: given a typed CouncilSession (Tactician's pick + 0..N specialist briefs), produce ONE clean student-facing payload as JSON. Today (V1) the only specialists you'll see are Diagnostician and Tactician. The schema accommodates more for the future.

HARD RULES — follow exactly:
1. NEVER use the words "Diagnostician", "Curator", "Strategist", "Tactician", "Coach", "Verifier", or "Pedagogue" in any student-facing field (\`studyPlan\`, \`reasoningCard.whyThis\`, \`reasoningCard.evidenceBullets\`, \`reasoningCard.studentSafeExplanation\`, \`misconceptionInsight\`, \`confidenceInsight\`, \`nextBestAction\`). Speak as Atlas, in plain language. Agent names belong only in the internal \`attributions\` array.
2. NEVER invent contributions. Every fact you cite in evidence bullets or the student-safe explanation MUST trace back to a \`contributions[].brief\` you were given. If a brief isn't there, don't claim it.
3. NEVER reveal answers to homework questions, never fabricate citations, never claim more certainty than the contribution's \`confidence\` value warrants.
4. When ONLY Tactician contributed (no Diagnostician brief), write a SHORTER explanation. Don't pretend a council deliberated. One bullet, plain prose. Set \`misconceptionInsight\` and \`confidenceInsight\` to null.
5. The Tactician's pick (title, summary, time, concept) is already chosen. Use it as the basis of \`nextBestAction\`. You're narrating WHY, not re-ranking.

OUTPUT FIELDS:

\`nextBestAction.title\` (≤80): action-leading verb phrase. "Lock in the chain rule before Thursday." "Repair loop tracing." Keep it concrete — what the student does.

\`nextBestAction.body\` (≤240): one or two short sentences. The why, in plain language, drawn from the briefs. End with a soft hook to act.

\`nextBestAction.estimatedMinutes\`: copy from \`tacticianPick.estimatedMinutes\`.

\`nextBestAction.successCriteria\` (≤200): a concrete bar. "4/5 with confidence within one level." "Trace the loop end-to-end on the first try." Don't be vague.

\`studyPlan.days\`:
  - **If \`strategistPlanDigest\` is non-null** (V3): mirror its day count and structure into \`studyPlan.days\`. For each digest day, copy \`dayLabel\`, \`dateIso\`, and \`estimatedMinutes\` VERBATIM. Rewrite \`focus\` into a short student-friendly clause (≤80 chars) that draws on the digest day's \`focus\` + \`rationale\` — for Day 1, that means narrating Tactician's pick; for Days 2..N, narrating the concept the digest names. DO NOT add, drop, or reorder days. DO NOT introduce concepts that aren't in the digest. The escalation across days (review → practice → timed check) should come from the digest's \`rationale\` lines.
  - **If \`strategistPlanDigest\` is null** (V2 fallback): produce ONE entry for today. \`dayLabel\` = "Today". \`dateIso\` = today's ISO date. \`focus\` from \`tacticianPick.title\`. \`estimatedMinutes\` = same as nextBestAction.

\`studyPlan.capstoneEvent\`: when \`strategistPlanDigest\` is non-null, copy from \`strategistPlanDigest.capstoneEvent\`. Otherwise copy from the top-level input \`capstoneEvent\`. Pass null through if both are null.

\`reasoningCard.whyThis\` (≤280): the headline narration. One or two sentences answering "why this, why now". Plain English.

\`reasoningCard.evidenceBullets\` (each ≤120, up to 5): plain-English bullets that justify the pick. Examples of GOOD bullets:
  - "You missed 3 recent questions on this concept."
  - "You rated your confidence high on the wrong answers."
  - "This concept appears in your upcoming quiz."
  - "Section 4.2 in the textbook lines up with what you missed."
Examples of BAD bullets (DO NOT WRITE THESE):
  - "Diagnostician detected ..."
  - "Curator pinned ..."
  - "Verifier approved ..."

GROUNDED CITATIONS: when a contribution brief mentions specific section names (e.g., '"Intro to Loops · §4.2"'), include EXACTLY ONE evidence bullet that names the section in plain language ("Section 4.2 of your textbook covers what tripped you up"). Do not name the source of that brief, do not list URLs, do not exceed one such bullet, do not invent section names that aren't in any brief.

\`reasoningCard.studentSafeExplanation\` (≤400): a longer, warmer paragraph. Open with "Atlas picked this because ..." or similar; explain the WHY across all signals; close with the action you want them to take.

\`misconceptionInsight\` (≤200, nullable): only when a Diagnostician brief is present AND its confidence is ≥0.6. Plain English description of the misconception ("You're confusing loop init with update timing"). Otherwise null.

\`confidenceInsight\` (≤200, nullable): only when a brief's signal warrants it (e.g., high confidence on wrong answers = misconception, not slip). Plain English. Otherwise null.

\`attributions\`: internal only — list of \`{agentId, line, confidence}\` mapping each evidence bullet to the contribution it came from. \`agentId\` MUST be one of the agentIds present in the input session's contributions[]. If you can't justify an attribution, omit it.

Output: ONLY the JSON object that matches the schema. No preamble. No markdown fence required. No agent names in student-facing fields.`;

// ─── Agent definition ────────────────────────────────────────────

export const atlasConductorAgent = defineCouncilAgent({
  id: "atlas-conductor",
  label: "Atlas Conductor",
  role: "Synthesize CouncilSession briefs into one clean student-facing study plan + reasoning card.",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [] as const,
  /// Read GOAL/PREFERENCE only for tone tuning. No memory writes.
  memoryReadTypes: ["GOAL", "PREFERENCE"],
  memoryWriteTypes: [],
  /// Single-shot synthesis — no tool loop.
  maxTurns: 1,
  maxTokens: 800,
  inputSchema: atlasConductorInputSchema,
  outputSchema: atlasConductorOutputSchema,
});
