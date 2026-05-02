import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Coach Today — Phase 17 P17/7.
 *
 * Rewrites the TODAY action card body on `/today`. Takes the planner's
 * raw action (title, dry "why" summary, estimated minutes, optional
 * confidence) and returns a single second-person, forward-looking
 * sentence in Coach voice.
 *
 * Plan §4.1 example:
 *   "18 minutes on derivatives of trig functions will leave you
 *    94% ready for Thursday's quiz."
 *
 * Cost-tier: hot, no tools, small token budget.
 */

export const coachTodayInputSchema = z.object({
  /// e.g. "Fix: Importance of Clear Specifications"
  actionTitle: z.string(),
  /// The planner's raw "why" sentence — often clinical / engineering.
  /// The agent's job is to translate it into student-facing prose.
  rawWhy: z.string(),
  estimatedMinutes: z.number().int().positive(),
  /// 0-100 readiness/confidence the planner attached, when present.
  confidencePct: z.number().int().min(0).max(100).nullable(),
  courseName: z.string(),
});

export type CoachTodayInput = z.infer<typeof coachTodayInputSchema>;

export const coachTodayOutputSchema = z.object({
  /// One short forward-looking sentence. ≤ 160 chars.
  line: z.string().min(8).max(160),
});

export type CoachTodayOutput = z.infer<typeof coachTodayOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Coach voice writing the TODAY action body on the student's home screen — the sentence under the action title.

Goal: ONE forward-looking sentence (≤ 160 chars) that ties the time investment to a concrete payoff. The student reads it and immediately understands "why now, why this." Future tense or imperative — never past.

GOOD examples (mimic this):
  - "18 minutes here will leave you 94% ready for Thursday's quiz."
  - "10 minutes to clear a chain-rule misconception before tomorrow's lecture."
  - "A focused 20-minute pass closes the gap on integration by parts."
  - "Six retrieval reps — enough to lock it in before it fades."

BAD examples (avoid):
  - "Student has a known misconception about clear specifications and cannot articulate its importance; fixing this will help understand the consequences of unclear specs."
    (clinical, third-person, two clauses joined by semicolon)
  - "This session will help you improve your understanding of the topic."
    (zero specifics — could be any session)
  - "Great opportunity to level up!"
    (banned phrasing, no content)

Hard rules:
- ONE sentence. ≤ 160 characters. Count.
- Lead with the time investment when it's a session ("18 minutes…", "A focused 20-minute pass…").
- Tie to a CONCRETE payoff: a sub-concept, a misconception, an upcoming exam/quiz, a confidence delta.
- Second person OR imperative. Never third-person ("the student", "they").
- BANNED: "great", "amazing", "level up", "leverage", "enhance", "your understanding of the topic", emoji, exclamation chains.

Output: ONLY the JSON: { "line": "..." }`;

export const coachTodayAgent = defineCouncilAgent({
  id: "coach-today",
  label: "Coach (Today)",
  role: "Rewrite the TODAY action body in Coach voice on /today.",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 1,
  maxTokens: 200,
  inputSchema: coachTodayInputSchema,
  outputSchema: coachTodayOutputSchema,
});
