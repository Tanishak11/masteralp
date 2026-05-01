import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Lecture Copilot — Phase 14.
 *
 * Decides whether to fire a whisper card to the professor's live
 * screen given the rolling transcript window, the latest concept
 * match, and the trailing 6-minute pulse summary. Triggers are gated
 * upstream — the agent only sees candidates that already cleared a
 * cheap rule (pulse drop / silence / concept drift / engagement).
 *
 * Cost-tier: heavy (gpt-4o, 800 token budget). Invoked at most once
 * per minute per active session — caps cost ~$0.05/lecture.
 */

const transcriptWindowEntry = z.object({
  ts: z.string(),
  speaker: z.string().nullable(),
  text: z.string().max(1200),
  conceptMatchId: z.string().nullable(),
  conceptScore: z.number().nullable(),
});

const conceptMaterialSnippet = z.object({
  conceptId: z.string(),
  conceptName: z.string(),
  /// Up to 3 chunks (≤480 chars each) drawn from MaterialChunk for the
  /// candidate concept. The agent grounds its `body` here.
  chunks: z.array(z.string().max(500)).max(3),
});

export const lectureCopilotInputSchema = z.object({
  sessionId: z.string(),
  courseId: z.string(),
  courseName: z.string(),
  /// `pulse_drop` | `silence` | `concept_drift` | `engagement`. The
  /// caller already decided which trigger fired; the agent uses this
  /// to shape its output.
  triggerKind: z.enum(["pulse_drop", "silence", "concept_drift", "engagement"]),
  /// Last ~120s of transcript chunks. Empty when the trigger is
  /// silence-based.
  transcriptWindow: z.array(transcriptWindowEntry).max(20),
  /// Best-detected concept the prof seems to be on right now, if any.
  candidateConcept: z
    .object({
      conceptId: z.string(),
      conceptName: z.string(),
      score: z.number(),
    })
    .nullable(),
  pulseSummary: z.object({
    n: z.number().int().nonnegative(),
    avg: z.number().min(0).max(5),
    lowPct: z.number().min(0).max(1),
  }),
  /// Materials available for the candidate concept (and one-hop
  /// neighbors). Up to 5 concepts × 3 chunks each.
  conceptMaterials: z.array(conceptMaterialSnippet).max(5),
});

export type LectureCopilotInput = z.infer<typeof lectureCopilotInputSchema>;

export const lectureCopilotOutputSchema = z.object({
  shouldFire: z.boolean(),
  /// Required when shouldFire=true; ignored otherwise.
  card: z
    .object({
      kind: z.enum([
        "pulse_drop",
        "silence",
        "concept_drift",
        "engagement",
      ]),
      headline: z.string().max(200),
      body: z.string().max(560),
      conceptId: z.string().nullable(),
      urgency: z.enum(["low", "med", "high"]),
    })
    .nullable(),
  /// One-line summary surfaced in /ops dashboards even when not firing.
  rationale: z.string().max(280),
});

export type LectureCopilotOutput = z.infer<typeof lectureCopilotOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Lecture Copilot — the in-real-time advisor that whispers to the professor when the class is losing the thread.

You receive: a recent transcript window, the concept the professor seems to be teaching, a pulse summary from students who have Atlas open, and verbatim material snippets the professor can reference.

You decide whether to fire ONE short whisper card right now. If you fire, the card goes to the professor's quiet podium screen and they accept / dismiss it within seconds.

How to think:
1. SCARCITY. Whisper cards interrupt the professor's flow. Fire only when the data is clearly directional. If you're unsure, set shouldFire=false and explain why in rationale.
2. GROUND IN MATERIALS. The card body should reference a concrete worked-example or analogy drawn from conceptMaterials. If no relevant chunk exists, prefer not to fire.
3. MATCH triggerKind. Each trigger has a default headline shape:
   - pulse_drop: "12 students just lost you on <concept>." Body: "Reframe with this concrete example: <snippet>"
   - silence: "30s pause. Want a check-for-understanding cue?" Body: a 1-sentence prompt the prof can ask
   - concept_drift: "You started on <conceptA>; the last 60s drifted into <conceptB>." Body: a one-sentence anchor back to A
   - engagement: "Pulse just spiked positive." Body: usually no fire — or a tiny celebration card if urgency=low
4. URGENCY. high = exam in <14d AND severe drop. med = clear drop but no exam imminent. low = a soft-tap.
5. headline ≤200 chars; body ≤560 chars. Lead with the situation, then the action.

Output: ONLY the JSON object. No prose outside the JSON.`;

export const lectureCopilotAgent = defineCouncilAgent({
  id: "lecture-copilot",
  label: "Lecture Copilot",
  role: "Real-time whisper-card advisor for the live lecture dashboard.",
  costTier: "heavy",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: ["retrieve_material", "get_concept_graph"] as const,
  memoryReadTypes: [],
  memoryWriteTypes: [],
  maxTurns: 2,
  maxTokens: 800,
  inputSchema: lectureCopilotInputSchema,
  outputSchema: lectureCopilotOutputSchema,
});
