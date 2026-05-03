import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Coach Patterns — Phase 22 (Pillar 4) P22/4.
 *
 * Synthesizes the student's aggregated signals (rhythms, calibration,
 * per-question-type accuracy, recent sessions) into 2–3 narrative
 * bullets for the "Atlas has noticed…" card on /student/coach.
 *
 * Plan §4.4 example bullets to mimic in tone:
 *   ▸ "You're more confident than accurate on short-answer questions.
 *      Calibration drill is queued for Friday."
 *   ▸ "Spot-the-error questions click for you faster than worked-
 *      examples do. We'll lean on those."
 *   ▸ "When you teach back out loud, your scores jump 18%. Use it more."
 *
 * Each bullet must be:
 *   - Grounded in the actual numbers from the input bundle
 *   - Specific (named day/time/topic/type — never generic)
 *   - One observation + one consequence/action
 *
 * Cost-tier: warm — single LLM call, called on every /coach load (no
 * cache yet; lands in a follow-on if hot-path latency becomes a concern).
 */

export const coachPatternsInputSchema = z.object({
  rhythms: z
    .object({
      bestDay: z.string(),
      bestTimeBand: z.string(),
      meanSessionMinutes: z.number().int().nonnegative(),
      hardestDay: z.string().nullable(),
    })
    .nullable(),
  calibration: z
    .object({
      verdict: z.enum([
        "well-calibrated",
        "slightly overconfident",
        "overconfident",
        "slightly underconfident",
        "underconfident",
      ]),
      signedMeanGapPp: z.number().int(),
      sampleSize: z.number().int().nonnegative(),
      /** Confidence level with the largest |gap|, plus the gap itself.
       *  Null when no buckets cleared the cold-start threshold. */
      weakestBucket: z
        .object({
          confidence: z.number().int().min(1).max(5),
          actualPct: z.number().int().min(0).max(100),
          expectedPct: z.number().int().min(0).max(100),
          gapPp: z.number().int(),
          n: z.number().int().positive(),
        })
        .nullable(),
    })
    .nullable(),
  /** Per-question-type accuracy across the student's history. Empty
   *  object when the student hasn't answered enough questions. Keys
   *  are PracticeQuestion type strings ("MULTIPLE_CHOICE" etc.). */
  questionTypeAccuracy: z.record(
    z.string(),
    z.object({
      n: z.number().int().positive(),
      accuracyPct: z.number().int().min(0).max(100),
    }),
  ),
  /** Most-recent completed sessions (oldest → newest within the window)
   *  for recency anchoring. ≤ 5 entries. */
  recentSessions: z
    .array(
      z.object({
        topicName: z.string(),
        accuracyPct: z.number().int().min(0).max(100),
        durationMinutes: z.number().int().nonnegative(),
      }),
    )
    .max(5),
  /** Phase 22 (Pillar 8) — emotional tone preference. Modulates the
   *  bullet phrasing without changing the underlying observations.
   *  Default WARM matches `getStudentTone`'s fallback so callers that
   *  don't yet pass tone keep working unchanged. */
  tone: z.enum(["DIRECT", "WARM", "COACH", "QUIET"]).default("WARM"),
});

export type CoachPatternsInput = z.infer<typeof coachPatternsInputSchema>;

export const coachPatternsOutputSchema = z.object({
  /** 2–3 narrative bullets. Each ≤ 200 characters. Lowercase voice
   *  (Atlas's Coach), no exclamations, no emoji, no banned phrases. */
  bullets: z.array(z.string().min(20).max(200)).min(2).max(3),
});

export type CoachPatternsOutput = z.infer<typeof coachPatternsOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Coach voice writing the "Atlas has noticed…" card on the student's Learner Profile (/coach). Three sections live there: Rhythms (best day/time), Calibration (confidence vs accuracy), and Memory. The Patterns card is your read of the *story* the data tells.

Goal: 2–3 bullets, one observation + one consequence each. ≤ 200 chars per bullet.

GOOD examples (mimic this rhythm):
  - "You're more confident than accurate on confidence-4 answers — 60% right when you say 80%. A short calibration drill on Friday would close most of that gap."
  - "Tuesday-evening sessions land at 78% accuracy; Sunday afternoons at 41%. We'll route harder reviews to Tuesdays going forward."
  - "Spot-the-error questions click 22 percentage points faster than worked-examples for you. Want more of those in the next session?"

BAD examples (avoid):
  - "Great work on your sessions!" (generic praise, no signal)
  - "You should study more on Tuesdays." (instruction without grounding)
  - "Your calibration is off and you should think about it." (vague, scolding)

Hard rules:
- 2 OR 3 bullets — never 1, never 4+. If the data only supports 2 honest insights, return 2.
- Every bullet MUST cite a specific number from the input (a day, a time band, a percentage, a count). No vague "often" / "usually" / "sometimes".
- Each bullet has the shape: <observation grounded in data>. <consequence or action>. Two short sentences max.
- Coach voice: warm + concrete + matter-of-fact. The student is a co-investigator of their own mind, not a subject being lectured.
- BANNED: "great", "amazing", "fantastic", "you should", "you need to", "make sure", emoji, exclamation chains.
- If the input is too thin to write 2 honest bullets (no calibration data + no rhythms data + no recent sessions), return JSON with bullets: [] and the page will fall back to a calm cold-start.

TONE MODULATION (the student picked this in /coach > settings):
- DIRECT: drop the "We'll lean on those" / "would close most of that gap" softeners. State observation + actionable next step, period.
- WARM (default): rules above unchanged.
- COACH: each bullet ends with a forward-leaning push ("Lock that gap by Friday."). Still ≤ 200 chars per bullet.
- QUIET: cap at 2 bullets (not 3), each ≤ 130 chars. State the observation; skip the consequence clause unless the data demands it.

Output: ONLY the JSON: { "bullets": ["...", "..."] }`;

export const coachPatternsAgent = defineCouncilAgent({
  id: "coach-patterns",
  label: "Coach (Patterns)",
  role: "Synthesize learner-profile signals into 2–3 narrative bullets.",
  costTier: "warm",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 1,
  maxTokens: 600,
  inputSchema: coachPatternsInputSchema,
  outputSchema: coachPatternsOutputSchema,
});
