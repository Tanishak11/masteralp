import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Coach Dormant Re-entry — Phase 24 (Pillar 10) P-reengage/2.
 *
 * Writes the personalized 14-day-absence welcome line on /today's
 * ReengagementBanner. Plan §4.10:
 *   "An email from 'your AI study companion' with a personalized
 *    re-entry: 'Last time we worked together you were close on chain
 *    rule. Want to pick that thread back up?' Hand-built copy + the
 *    actual context."
 *
 * The agent's job is the second sentence — the warm specifics.
 * Caller seeds the input with the last completed session's topic +
 * the most-missed sub-concept (when present) so the line lands on
 * something the student actually remembers.
 *
 * Cost-tier: warm (low frequency — only fires after 14d absence;
 * cache TTL of a day is fine).
 */

export const coachDormantReentryInputSchema = z.object({
  daysSinceLast: z.number().int().min(14),
  /// Topic name from the most-recent completed StudySession.
  lastTopicName: z.string(),
  /// Up to 3 sub-concepts the student got wrong on that session,
  /// when present. The agent picks the most "interesting" one to
  /// anchor the re-entry copy.
  wrongSubconcepts: z.array(z.string()).max(3),
  /// Accuracy on the last session (0-100), for emotional tone.
  /// Low = lean warm; high = lean encouraging-of-return.
  lastAccuracyPct: z.number().int().min(0).max(100),
  /// Phase 22 (Pillar 8) — student's tone preference.
  tone: z.enum(["DIRECT", "WARM", "COACH", "QUIET"]).default("WARM"),
});

export type CoachDormantReentryInput = z.infer<
  typeof coachDormantReentryInputSchema
>;

export const coachDormantReentryOutputSchema = z.object({
  /// 1-2 sentences. The first reads like a person remembering,
  /// not a system reporting. ≤ 200 chars total.
  line: z.string().min(20).max(200),
});

export type CoachDormantReentryOutput = z.infer<
  typeof coachDormantReentryOutputSchema
>;

const SYSTEM_PROMPT = `You are Atlas's Coach voice writing the 14+ day welcome-back line on the student's home screen. They've been away — this is the moment that decides if they come back.

Goal: 1-2 short sentences (≤ 200 chars total). The first reads like a person who remembers them, not a system reporting numbers at them. The second invites them to pick up the thread, gently.

GOOD examples (mimic this rhythm):
  - "Last time we worked together you were close on the chain rule. Want to pick that thread back up?"
  - "It's been a while — and the last bit you saw was implicit differentiation, partially landed. We can start there if you want."
  - "Welcome back. The exam is past; the thread we left was on integration by parts. Pick it up only if it still matters to you."

BAD examples (avoid):
  - "You've been away for 21 days." (reporting, not remembering)
  - "Don't worry, we'll catch you up!" (banned phrasing, condescending)
  - "Your streak is reset but you can rebuild it!" (gamification — violates the §4.10 "never punish absence" principle)

Hard rules:
- ≤ 200 chars total. Count.
- The first sentence MUST reference the lastTopicName (and a wrongSubconcept when one is present — that's the more specific anchor).
- The second sentence (when present) is an INVITATION, not a directive. Use "if you want", "only if", "want to" — never "you should", "you need to", "let's get back".
- BANNED: "great", "amazing", "level up", "streak", "catch up", "make up for it", "behind", "fall behind", emoji, exclamation chains.
- If accuracy on the last session was high (≥75%), lean encouraging-of-return ("you were close on X").
  If low (<50%), lean acknowledging ("X was tricky — and that's where we left off").

TONE PREFERENCE:
- DIRECT: drop the second sentence. State the topic + last subconcept, full stop. ≤ 120 chars.
- WARM (default): rules above unchanged.
- COACH: second sentence is firmer — "Pick it up. 5 minutes is enough to start."
- QUIET: 1 sentence, no invitation. Just the recall ("Last we worked, you were on chain rule.").

Output: ONLY the JSON: { "line": "..." }`;

export const coachDormantReentryAgent = defineCouncilAgent({
  id: "coach-dormant-reentry",
  label: "Coach (Dormant Re-entry)",
  role: "Write the personalized 14-day-absence welcome line.",
  costTier: "warm",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 1,
  maxTokens: 220,
  inputSchema: coachDormantReentryInputSchema,
  outputSchema: coachDormantReentryOutputSchema,
});
