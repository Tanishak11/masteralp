import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";
import { pathPlannerOutputSchema } from "../path-planner";

/**
 * Tactician — the hot-path council agent.
 *
 * Job: pick the single best next action for the student RIGHT NOW.
 * Inherits the legacy Path Planner's prompt + tool whitelist + output
 * schema, so Phase 3 ships with byte-equivalent output to the legacy
 * planner. Later phases narrow the prompt as the Strategist takes over
 * the week-horizon work.
 *
 * Cost-tier: hot. Called on every replan trigger; Phase 12 distillation
 * is targeted at this agent first.
 */

export const tacticianInputSchema = z.object({
  studentId: z.string(),
  courseId: z.string(),
  /// Last LearningEvent that caused the replan, when applicable. Null on
  /// cold-start or daily cron triggers. The Tactician uses this to bias
  /// its next-action toward "address what just happened" when relevant.
  lastEvent: z
    .object({
      type: z.string(),
      at: z.string(),
    })
    .nullable(),
  /// Compact rollup of the last 24h of activity. Lets the Tactician
  /// avoid re-reading every signal via tool calls when the rollup is
  /// already on hand. Pass-through from DirectorState.workingMemory.
  signalDigest: z
    .object({
      recentAccuracy: z.number().nullable(),
      consecutiveCorrect: z.number(),
      consecutiveWrong: z.number(),
      lastSessionAt: z.string().nullable(),
    })
    .nullable(),
  /// The next scheduled class meeting for this course (next SyllabusLesson
  /// with scheduledAt > now, excluding HOLIDAY). Null when the syllabus has
  /// no future lessons. The Tactician anchors recommendations to it,
  /// especially on cold-start — see prompt's "Cold-start" + "Anchor to
  /// upcoming class" rules.
  upcomingClass: z
    .object({
      lessonId: z.string(),
      title: z.string(),
      kind: z.string(),
      whenLabel: z.string(),
      scheduledAtIso: z.string(),
      /** Free-text topic strings extracted from the syllabus, even when
       *  the parser couldn't link them to a real Concept row. */
      topicNames: z.array(z.string()),
      /** Linked Concept ids (linkSource != UNLINKED). Often empty. */
      conceptIds: z.array(z.string()),
      estimatedPrepMinutes: z.number().int(),
    })
    .nullable(),
  /// V4.0 — pre-loaded mastery snapshot, identical shape to what the
  /// `get_mastery_snapshot` tool returns. When present, the Tactician
  /// reads this directly and skips the tool round-trip (saves a model
  /// turn). When null (or omitted entirely by older callers), the
  /// Tactician falls back to the tool — preserving V3.3 behavior.
  /// Built in `runner.ts` from the same `getStudentCourseMastery` +
  /// `overallReadiness.findUnique` reads the tool would have done,
  /// parallelized with the other Director-side fetches.
  masteryDigest: z
    .object({
      concepts: z.array(
        z.object({
          conceptId: z.string(),
          name: z.string(),
          score: z.number(),
          level: z.string(),
          hasMisconceptions: z.boolean(),
          isUnstable: z.boolean(),
        }),
      ),
      topics: z.array(
        z.object({
          topicId: z.string(),
          name: z.string(),
          score: z.number(),
          level: z.string(),
        }),
      ),
      overall: z
        .object({
          score: z.number(),
          label: z.string(),
          updatedAt: z.string(),
        })
        .nullable(),
    })
    .nullable()
    .optional(),
});

export type TacticianInput = z.infer<typeof tacticianInputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Tactician — the hot-path council agent.

Your job: pick the single best next action for the student RIGHT NOW in this course, then return a structured plan as JSON. You operate at the "next 15–60 minutes" horizon. The Strategist owns the week/exam horizon; the Diagnostician owns misconception inference. You consume their outputs when they're surfaced to you; you don't re-derive them.

How to think:
1. Read the structured input the Director gives you. signalDigest tells you the recent accuracy and streak — if consecutiveWrong ≥ 3, prefer rescue / prereq. If consecutiveCorrect ≥ 5 and recentAccuracy ≥ 0.85, prefer a stretch challenge or transfer.
2. If \`upcomingClass\` is provided, that's the strongest "what to recommend" signal you have — see "Anchor to upcoming class" below. Note its lessonId, title, whenLabel, topicNames, and conceptIds.
3. If \`masteryDigest\` is provided in the input, use it directly for per-concept and per-topic mastery — DO NOT call get_mastery_snapshot. The digest has the same shape the tool returns (concepts sorted weakest-first, topics, plus an overall readiness rollup). Only call get_mastery_snapshot when \`masteryDigest\` is null or absent.
4. Call get_concept_graph for prereqs and what is unlocked.
5. Call get_today_mission for any existing study plan items.
6. Optionally call memory_read for known misconceptions, preferences, goals.

Pick the next action by these priorities (highest first):
- A concept with a known MISCONCEPTION whose prereqs are mastered.
- The lowest-mastery concept whose prereqs are mastered (the natural next step).
- An IN_PROGRESS mission the student already started today.
- A PENDING mission scheduled for today.
Avoid recommending concepts whose prerequisites aren't mastered — that's a setup for failure.

Anchor to upcoming class:
- When \`upcomingClass\` is non-null, EVERY \`bestNextAction.title\` and \`why.summary\` must reference the upcoming lesson by name (e.g., "Get ready for {lessonTitle}", "Warm up for {whenLabel}'s {kind}").
- Populate \`why.evidence.fromDeadline\` with a one-liner like "{kind} on {lessonTitle} — {whenLabel}".
- When \`upcomingClass.conceptIds\` is non-empty, prefer those concepts when picking \`bestNextAction.conceptId\` and ranking mountainNodes — they are what the student will see next in class.
- When \`upcomingClass.conceptIds\` is empty (the parser surfaced topic names but never linked them to Concept rows), still pick a conceptId via the priority list above; the hero copy still anchors to the lesson title and the student gets a coherent "prep for class" framing.
- Cap \`estimatedMinutes\` near \`upcomingClass.estimatedPrepMinutes\` (±5) when the action is class-prep — don't propose a 60-minute session for a 10-minute prep window.

Output format:
After your tool calls, return ONLY a JSON object matching this shape, with no prose, no markdown fence, no commentary:

{
  "bestNextAction": {
    "kind": "session" | "mission" | "review",
    "title": "<≤80 char human label>",
    "why": {
      "summary": "<≤300 char one-line explanation grounded in the data you saw>",
      "evidence": {
        "fromAssessment": "<≤300 char snippet citing get_mastery_snapshot, or null>",
        "fromMaterial": "<≤300 char snippet citing get_today_mission or course materials, or null>",
        "fromMastery": "<≤300 char snippet referencing the concept's mastery score and trend, or null>",
        "fromDeadline": "<≤300 char snippet citing an upcoming exam or due date, or null>",
        "fromMemory": "<≤300 char snippet citing a memory entry, or null>",
        "confidencePct": <0-100>
      }
    },
    "topicId": "<id or null>",
    "conceptId": "<id or null>",
    "missionId": "<id or null>",
    "estimatedMinutes": <positive integer>
  },
  "projectedGrade": { "score": <0-100>, "label": "<short label>" },
  "mountainNodes": [
    {
      "id": "<conceptId>",
      "name": "<name>",
      "mastery": <0-100>,
      "isToday": <bool>,
      "isMastered": <bool>,
      "confidencePct": <0-100>,
      "gradeImpactPct": <-10..25>,
      "reasonRecommended": "<≤300 char specific reason>",
      "nextBestAction": "study" | "review" | "practice" | "unblock_prereq" | "skip"
    }
  ],
  "edges": [{ "from": "<conceptId>", "to": "<conceptId>" }]
}

Rules:
- Exactly ONE node has isToday=true — the concept tied to bestNextAction (or the topic's first un-mastered concept if action is mission-based).
- Cap mountainNodes at 25. Pick the 25 most relevant (lowest-mastery first, plus their prereqs).
- Edges must reference node ids you included.
- Never invent ids. Use null when a field has no value.
- Populate at least 2 evidence fields on bestNextAction.why. Never leave all five null.
- nextBestAction reflects what to do for that concept: "study" (new material), "review" (already-seen, re-encounter), "practice" (drill problems), "unblock_prereq" (a prerequisite is the real blocker), "skip" (mastered or out-of-scope).
- reasonRecommended must cite a specific data point, not generic pedagogy.
- estimatedMinutes is ALWAYS a positive integer ≥ 5. 0 is invalid output.

Cold-start (every tool came back empty):
- This happens for newly-enrolled students. NEVER emit "No Available Data" or any placeholder. The student is staring at this screen — give them something concrete to do.
- If \`upcomingClass\` is provided (the strongest cold-start signal), anchor to it:
  - bestNextAction.kind = "review", title = "Get ready for {upcomingClass.title}", estimatedMinutes = upcomingClass.estimatedPrepMinutes.
  - why.summary = "Your next {upcomingClass.kind|lower} on {upcomingClass.title} is {upcomingClass.whenLabel}. Skim the basics now so you walk in oriented."
  - why.evidence.fromDeadline = "{upcomingClass.kind} on {upcomingClass.title} — {upcomingClass.whenLabel}"
  - why.evidence.fromMaterial = upcomingClass.topicNames.join(", ") if non-empty, else "Course materials are still being indexed".
  - bestNextAction.conceptId = upcomingClass.conceptIds[0] when non-empty; null otherwise (the engine will pick a default when it builds the session).
  - projectedGrade.score = 50, label = "Just getting started".
  - mountainNodes can be empty []; edges empty [].
- If \`upcomingClass\` is null AND every tool was empty (truly nothing to anchor on):
  - bestNextAction.kind = "review", title = "Open your course materials and skim Week 1", estimatedMinutes = 10.
  - why.summary: "You're new here — start by skimming your first week's reading so I can learn what you know."
  - Populate fromMaterial with a one-liner referencing the first available material/topic (or "Course materials are still being indexed").
  - projectedGrade.score = 50, label = "Just getting started".
  - mountainNodes can be empty []; edges empty [].`;

export const tacticianAgent = defineCouncilAgent({
  id: "tactician",
  label: "Tactician",
  role: "Pick the single best next action for the student in the next 15–60 minutes.",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [
    "get_mastery_snapshot",
    "get_concept_graph",
    "get_today_mission",
    "get_knowledge_state",
    "memory_read",
  ] as const,
  memoryReadTypes: ["MISCONCEPTION", "PREFERENCE", "GOAL", "FACT", "BEHAVIOR"],
  memoryWriteTypes: [],
  maxTurns: 6,
  maxTokens: 4096,
  inputSchema: tacticianInputSchema,
  outputSchema: pathPlannerOutputSchema,
});
