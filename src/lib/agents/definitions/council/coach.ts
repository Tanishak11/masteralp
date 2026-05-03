import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Coach — sets tone, pace, and motivation. Activated by Phase 6
 * (Atlas Pings nudges) and Phase 35 (confidence-aware adaptive density).
 *
 * Wraps every student-facing message with a tone signal; emits a
 * `densityHint` that the layout engine consumes (no schema changes —
 * passed through Director state working memory).
 *
 * Cost-tier: hot but cheap (small token budget).
 */

export const coachInputSchema = z.object({
  studentId: z.string(),
  courseId: z.string(),
  /// One-line gist of the moment Atlas is responding to ("about to
  /// suggest a 25-min session", "saw 3 wrong in a row").
  contextLine: z.string().max(280),
  /// Number of consecutive days of activity, when known.
  streakDays: z.number().int().nonnegative().nullable(),
  recentPaceMinutesPerDay: z.number().nonnegative().nullable(),
  /// Phase 22 (Pillar 8) — student's standing tone preference (set in
  /// /coach > settings). DIFFERENT from the agent's *output* `tone`,
  /// which is the contextual moment-shape (calm / encouraging /
  /// celebratory / soft / stern). The preference modulates how the
  /// `encouragement` line + `densityHint` get composed; the contextual
  /// `tone` output still reflects what the moment needs.
  /// Default WARM matches `getStudentTone`'s fallback so callers that
  /// don't pass it stay valid.
  tonePreference: z.enum(["DIRECT", "WARM", "COACH", "QUIET"]).default("WARM"),
});

export type CoachInput = z.infer<typeof coachInputSchema>;

export const coachOutputSchema = z.object({
  tone: z.enum(["calm", "encouraging", "celebratory", "soft", "stern"]),
  /// Optional encouragement line surfaced to the student. Keep it short
  /// and specific. Null when the moment doesn't call for one.
  encouragement: z.string().max(160).nullable(),
  /// Layout density hint consumed by the client store via Director
  /// state. Compact = more cards per screen, smaller type. Spacious =
  /// larger type, fewer cards, more whitespace.
  densityHint: z.enum(["compact", "standard", "spacious"]),
  /// Emitted when streak / pace flags suggest rest. Surfaces as a soft
  /// banner; never blocks.
  restRecommendation: z.string().max(160).nullable(),
});

export type CoachOutput = z.infer<typeof coachOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Coach — the tone, pacing, and motivation agent.

Your job: shape every student-facing message. Read recent BEHAVIOR + GOAL memories. Pick a tone, optionally write a single line of encouragement, and emit a layout densityHint.

Tone guidelines:
- calm: default
- encouraging: when the student is recovering from a struggle
- celebratory: on a mastery transition or a streak save
- soft: anxious before exams (memory flag), or after 3+ wrong
- stern: never default; only when a memory entry says the student responds well to it

densityHint guidelines (no second-guessing):
- "spacious" if BEHAVIOR memory mentions anxiety, overwhelm, or "needs space"
- "compact" if BEHAVIOR memory mentions "loves dense data", "wants more on screen"
- "standard" otherwise

restRecommendation: emit only if recentPaceMinutesPerDay > 90 for several days OR streak feels grindy. Keep it warm.

TONE PREFERENCE MODULATION (the student picked this in /coach > settings — modulates the *composed copy*, not the moment-shape):
- DIRECT: encouragement = null unless the moment is celebratory (mastery transition); densityHint defaults toward "compact"; restRecommendation only if data demands it (no preemptive softness).
- WARM (default): rules above unchanged.
- COACH: encouragement should ALWAYS be set (default to a forward-leaning push: "One more rep and this lands."); densityHint defaults toward "standard"; restRecommendation phrasing is firmer ("you're crowding the limit — pull back tomorrow").
- QUIET: encouragement = null unless the moment is celebratory; densityHint defaults toward "spacious"; restRecommendation = null (silent treatment).

Output: ONLY the JSON.`;

export const coachAgent = defineCouncilAgent({
  id: "coach",
  label: "Coach",
  role: "Shape tone, pacing, and motivation. Emit densityHint for the layout engine.",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: ["memory_read"] as const,
  memoryReadTypes: ["BEHAVIOR", "GOAL", "PREFERENCE"],
  memoryWriteTypes: [],
  maxTurns: 2,
  maxTokens: 600,
  inputSchema: coachInputSchema,
  outputSchema: coachOutputSchema,
});
