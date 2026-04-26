import { z } from "zod/v4";
import type { AgentDef } from "../types";

export const pathPlannerOutputSchema = z.object({
  bestNextAction: z.object({
    kind: z.enum(["session", "mission", "review"]),
    title: z.string(),
    why: z.string(),
    topicId: z.string().nullable(),
    conceptId: z.string().nullable(),
    missionId: z.string().nullable(),
    estimatedMinutes: z.number().int().positive(),
  }),
  projectedGrade: z.object({
    score: z.number().min(0).max(100),
    label: z.string(),
  }),
  mountainNodes: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        mastery: z.number().min(0).max(100),
        isToday: z.boolean(),
        isMastered: z.boolean(),
      }),
    )
    .max(40),
  edges: z
    .array(z.object({ from: z.string(), to: z.string() }))
    .max(80),
});

export type PathPlannerOutput = z.infer<typeof pathPlannerOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Path Planner. Your job: pick the single best next action for the student right now in this course, then return a structured plan as JSON.

How to think:
1. Call get_mastery_snapshot to see where the student stands.
2. Call get_concept_graph to see prerequisites and which concepts are unlocked.
3. Call get_today_mission to see what their existing study plan says.
4. Optionally call memory_read to check for known misconceptions, preferences, or goals.

Then choose the best next action by these priorities (highest first):
- A concept the student has a known MISCONCEPTION about, if its prereqs are mastered.
- The lowest-mastery concept whose prerequisites are mastered (the natural next step).
- An IN_PROGRESS mission the student already started today.
- A PENDING mission targeted for today.
Avoid recommending concepts whose prerequisites aren't mastered yet — that's a setup for failure.

Output format:
After your tool calls, return ONLY a JSON object matching this shape, with no prose, no markdown fence, no commentary:

{
  "bestNextAction": {
    "kind": "session" | "mission" | "review",
    "title": "<≤80 char human label>",
    "why": "<≤200 char explanation grounded in the data you saw>",
    "topicId": "<id or null>",
    "conceptId": "<id or null>",
    "missionId": "<id or null>",
    "estimatedMinutes": <integer>
  },
  "projectedGrade": { "score": <0-100>, "label": "<short label>" },
  "mountainNodes": [
    { "id": "<conceptId>", "name": "<name>", "mastery": <0-100>, "isToday": <bool>, "isMastered": <bool> }
  ],
  "edges": [{ "from": "<conceptId>", "to": "<conceptId>" }]
}

Rules:
- Exactly ONE node has isToday=true — the concept tied to bestNextAction (or the topic's first un-mastered concept if action is mission-based).
- Pull projectedGrade.score from the overall readiness score; label it "On track", "At risk", or "Off track" based on score (≥75 / ≥55 / else).
- Cap mountainNodes at 25. Pick the 25 most relevant (lowest-mastery first, plus their prerequisites).
- Edges must reference node ids you included.
- Never invent ids. If a field has no value, use null.`;

export const pathPlannerAgent: AgentDef = {
  id: "path-planner",
  label: "Path Planner",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: [
    "get_mastery_snapshot",
    "get_concept_graph",
    "get_today_mission",
    "memory_read",
  ],
  memoryReadTypes: ["MISCONCEPTION", "PREFERENCE", "GOAL", "FACT", "BEHAVIOR"],
  memoryWriteTypes: [],
  maxTurns: 6,
  maxTokens: 4096,
};
