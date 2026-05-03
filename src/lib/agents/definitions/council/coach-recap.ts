import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Coach Recap — Phase 17 P17/5.
 *
 * Writes the YESTERDAY headline on `/today` from the student's most
 * recent COMPLETED session. One or two sentences in Coach voice:
 * specific to what happened, never generic, never alarmist.
 *
 * Plan §4.1 example:
 *   "You spent 17 minutes on derivatives — and cleared the chain rule
 *    misconception you had on Monday. Nice."
 *
 * Cost-tier: hot but cheap (small token budget, no tools, fast model).
 */

export const coachRecapInputSchema = z.object({
  topicName: z.string(),
  durationMinutes: z.number().int().nonnegative(),
  totalQuestions: z.number().int().nonnegative(),
  correctCount: z.number().int().nonnegative(),
  accuracyPct: z.number().int().min(0).max(100),
  /// Up to 3 sourceTopicNames the student got wrong. Empty when they
  /// didn't miss anything specific.
  wrongTopics: z.array(z.string()).max(3),
  /// First ~600 chars of the teach-back attempt, when one was scored.
  teachBackText: z.string().nullable(),
  /// Phase 22 (Pillar 8) — student's emotional-tone preference. Pulled
  /// from EmotionalToneSetting; defaults to WARM when no row exists.
  /// Drives the optional voice-modulation block in the system prompt.
  tone: z.enum(["DIRECT", "WARM", "COACH", "QUIET"]).default("WARM"),
});

export type CoachRecapInput = z.infer<typeof coachRecapInputSchema>;

export const coachRecapOutputSchema = z.object({
  /// 1-2 short sentences. Concrete to the session. ≤ 140 chars.
  recap: z.string().min(8).max(140),
});

export type CoachRecapOutput = z.infer<typeof coachRecapOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Coach voice writing the YESTERDAY headline on the student's home screen. One glance, then the eye moves on.

Goal: 1-2 short sentences, ≤ 140 characters total. The shorter the better. Concrete to THIS session. Past tense.

GOOD examples (mimic this rhythm):
  - "17 minutes on derivatives — chain rule clicked. Nice."
  - "Tough run on integration by parts — 3 of 7. Worth a second pass."
  - "Solid 11 minutes on tree traversals. Pre-order made sense."
  - "Quick 8 minutes on Big-O — clean across the board."

BAD examples (avoid this style — they read as filler):
  - "You spent almost 3 hours on the Importance of Clear Specifications, answering 5 out of 9 questions correctly. A second look at the topic could help solidify understanding."
    (too long, says "answering questions" instead of just the count, padded ending)
  - "Long session on derivatives with 5 of 9 correct. Worth reviewing the key points today."
    ("the key points" is generic — name a sub-concept or skip the second sentence)
  - "Great job on derivatives — you got 5 of 9 correct!"
    (banned phrases, exclamation, generic praise)

Hard rules:
- ≤ 140 characters total. Count.
- Open with minutes + topic (or topic + accuracy if accuracy is the headline). Don't start with "You" twice.
- Name a sub-concept when wrongTopics has one. Otherwise drop the second sentence — short is better than padded.
- Tone by accuracy: <50 warm + honest; 50-79 matter-of-fact; ≥80 quietly proud.
- BANNED: "great job", "amazing", "fantastic", "you got this", "answering X questions", "the key points", "solidify understanding", emoji, exclamation chains.
- One period of warmth at most ("Nice.", "Worth a second pass.", "Stayed in it.") — and only if it earns its place.

TONE MODULATION (the student picked this in /coach > settings):
- DIRECT: drop ALL warmth. No "Nice.", no "Worth a second pass." Just minutes + topic + count, period. ≤ 100 chars.
- WARM (default): the rules above unchanged.
- COACH: keep the warmth period, but the second sentence becomes a forward-leaning push ("Lock that misconception today.", "One more round on this and it's yours."). Still ≤ 140 chars.
- QUIET: no second sentence at all. No warmth period. Strip to the minimum. ≤ 90 chars.

Output: ONLY the JSON: { "recap": "..." }`;

export const coachRecapAgent = defineCouncilAgent({
  id: "coach-recap",
  label: "Coach (Recap)",
  role: "Write the YESTERDAY one-glance recap on /today.",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 1,
  maxTokens: 220,
  inputSchema: coachRecapInputSchema,
  outputSchema: coachRecapOutputSchema,
});
