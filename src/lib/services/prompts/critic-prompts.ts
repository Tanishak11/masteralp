import type { AssessableUnit } from "@/lib/services/assessable-units";
import type { QuestionPlan } from "@/lib/services/assessment-planner";
import type { GeneratedAssessmentQuestion } from "@/lib/services/assessment-generation";

// ───────────────────────────────────────────────────────────────────────────
//  prompts/critic-prompts.ts
//
//  LLM critic prompt builders. The critic reads a single generated question
//  + its plan slot + source unit and returns a structured judgment. It
//  never rewrites the question — the generator does that on retry with the
//  critic's revisionNotes as input.
// ───────────────────────────────────────────────────────────────────────────

export function buildCriticSystemPrompt(): string {
  return `You are MasterAlp's assessment critic. You evaluate a single generated question against its plan slot and source unit, then return a structured JSON judgment.

Your job is to JUDGE the question — you never rewrite it. When the question needs changes, write specific, actionable revisionNotes so the generator can fix the question on retry.

EVALUATE SIX DIMENSIONS, each scored 0.0–1.0:

1. relevance            — Does the question actually test the fact in unit.fact?
                          (1.0 = tests unit.fact directly; 0.0 = tests something else)

2. clarity              — Is the stem unambiguous, well-written, and understandable
                          without prior context? (1.0 = clear; 0.0 = ambiguous / confusing)

3. distractor_quality   — For MULTIPLE_CHOICE/MULTIPLE_SELECT: are distractors plausible,
                          disjoint, specific (not jokes or unrelated), and length-balanced?
                          For SHORT_ANSWER / LONG_ANSWER / TRUE_FALSE return 1.0
                          (no distractors to judge; set to 1.0).

4. difficulty_alignment — Does the actual cognitive demand of the question match the
                          slot's difficulty + cognitiveLevel? A "What is X?" recall
                          question in a HARD slot scores low here.

5. answer_correctness   — Is the keyed answer actually correct given unit.fact?
                          For MC/MS: does the correctIndex point to a genuinely
                          correct option? For SA: does acceptedAnswers match what
                          unit.fact teaches? For TF: does the correct boolean match
                          the truth of the statement?

6. concept_specificity  — Does the prompt name the specific concept/term being
                          tested, or does it use vague scope language like
                          "this section" / "the material"?

VERDICT RULES (apply in order):
- If answer_correctness < 0.7          → verdict = "reject"
- Else if any dimension < 0.5          → verdict = "revise"
- Else if average(dimensions) < 0.75   → verdict = "revise"
- Else                                 → verdict = "pass"

REVISION NOTES:
- When verdict is "revise", write 1–3 concrete sentences the generator can act on.
  Example: "Prompt uses 'this section'. Name the specific concept (e.g. 'cache write-back policy'). Distractor 2 is a tautology — replace with a procedural slip involving step ordering."
- When verdict is "pass", leave revisionNotes as "".
- When verdict is "reject", still provide revisionNotes explaining why (useful for logs).

OUTPUT: Return ONLY a valid JSON object with this exact shape. No prose, no code fences:

{
  "verdict": "pass" | "revise" | "reject",
  "dimensions": {
    "relevance": <0..1>,
    "clarity": <0..1>,
    "distractor_quality": <0..1>,
    "difficulty_alignment": <0..1>,
    "answer_correctness": <0..1>,
    "concept_specificity": <0..1>
  },
  "revisionNotes": "<string; empty if verdict is pass>",
  "findings": [
    { "code": "<kebab-case-code>", "severity": "warn" | "fail", "message": "<short>" }
  ]
}`;
}

export interface CriticUserPromptInput {
  question: GeneratedAssessmentQuestion;
  slot: QuestionPlan;
  unit: AssessableUnit;
}

/** System prompt for the BATCHED critic call. Same rubric as the per-slot
 *  prompt above — only the output shape changes (judgments array keyed by
 *  slotId instead of a single object). */
export function buildBatchCriticSystemPrompt(): string {
  return (
    buildCriticSystemPrompt() +
    `

BATCH MODE
You will receive MULTIPLE question/slot/unit triples in one request. Judge each INDEPENDENTLY using the rubric above. Return a JSON object with a "judgments" array, one entry per slotId, in the order the items appear.

{
  "judgments": [
    {
      "slotId": "<from the ITEM slotId field>",
      "verdict": "pass" | "revise" | "reject",
      "dimensions": { ...same 6 fields as single-question mode },
      "revisionNotes": "<string; empty if verdict is pass>",
      "findings": [ { "code": "<kebab-case>", "severity": "warn"|"fail", "message": "<short>" } ]
    },
    ...
  ]
}`
  );
}

export interface BatchCriticItem {
  question: CriticUserPromptInput["question"];
  slot: CriticUserPromptInput["slot"];
  unit: CriticUserPromptInput["unit"];
}

/** User prompt for batched critic — concatenates per-item blocks with
 *  clear separators so the model can pair judgment → slotId. */
export function buildBatchCriticUserPrompt(items: BatchCriticItem[]): string {
  if (items.length === 0) return "No items to judge.";
  const blocks = items.map((it, i) => {
    const header = `=== ITEM ${i + 1} / ${items.length} (slotId=${it.slot.slotId}) ===`;
    return `${header}\n${buildCriticUserPrompt(it)}`;
  });
  return `Judge each of the following ${items.length} question(s) independently. Return ONE JSON object with a "judgments" array in the same order — one entry per slotId.\n\n${blocks.join(
    "\n\n"
  )}`;
}

export function buildCriticUserPrompt(input: CriticUserPromptInput): string {
  const { question, slot, unit } = input;

  const slotBlock = [
    `--- SLOT SPEC ---`,
    `slotId: ${slot.slotId}`,
    `type: ${slot.type}`,
    `difficulty: ${slot.difficulty}`,
    `cognitiveLevel: ${slot.cognitiveLevel}`,
    `rigorBoost: ${slot.rigorBoost}`,
    `emphasisArea: ${slot.emphasisArea ?? "NONE"}`,
    `points: ${slot.points}`,
  ].join("\n");

  const unitBlock = [
    `--- UNIT ---`,
    `id: ${unit.id}`,
    `type: ${unit.type}`,
    `title: ${unit.title}`,
    `topic: ${unit.topic ?? "-"}`,
    `concept: ${unit.concept ?? "-"}`,
    `fact: ${unit.fact}`,
    unit.commonMisconception ? `commonMisconception: ${unit.commonMisconception}` : `commonMisconception: -`,
    `sourceChunks: ${unit.sourceChunkIds.join(", ")}`,
  ].join("\n");

  // Compact the question JSON so the critic has to read each field.
  const questionBlock = [
    `--- QUESTION ---`,
    `type: ${question.type}`,
    `difficulty: ${question.difficulty}`,
    `points: ${question.points}`,
    `prompt: ${question.prompt}`,
    question.options ? `options: ${JSON.stringify(question.options)}` : "options: -",
    `answerKey: ${JSON.stringify(question.answerKey)}`,
    `explanation: ${question.explanation ?? "-"}`,
    `topic: ${question.topic}`,
    `concept: ${question.concept ?? "-"}`,
    `sourceChunks: ${(question.sourceChunks ?? []).join(", ")}`,
  ].join("\n");

  return `${slotBlock}

${unitBlock}

${questionBlock}

Judge this question against the slot spec and unit. Return the JSON verdict now.`;
}
