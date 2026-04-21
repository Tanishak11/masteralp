import type { AssessableUnit } from "@/lib/services/assessable-units";
import type {
  QuestionPlan,
  Difficulty,
  CognitiveLevel,
  EmphasisArea,
} from "@/lib/services/assessment-planner";
import type {
  ProfessorGuidance,
  PolicyRules,
} from "@/lib/services/assessment-generation";

// ───────────────────────────────────────────────────────────────────────────
//  prompts/question-prompts.ts
//
//  Per-type system + user prompt builders for the v2 assessment pipeline.
//
//  Each system prompt pins the slot spec (type, difficulty, cognitiveLevel,
//  rigorBoost, emphasis, points) as a hard constraint. The LLM is told to
//  return `{"error":"reason"}` rather than invent a question that ignores
//  the spec — the generator then retries with stricter instructions.
//
//  User prompt = guidance + policy + intelligence + coverage brief + one
//  unit block + optional REVISION NOTES (set on critic-driven retries).
// ───────────────────────────────────────────────────────────────────────────

export interface PromptBuildInput {
  slot: QuestionPlan;
  unit: AssessableUnit;
  guidance: ProfessorGuidance;
  policy: PolicyRules;
  intelligenceContext: string;
  coverageBrief: string;
  materialTitles: string[];
  revisionNotes?: string;
}

// ── System prompt ──────────────────────────────────────────────────────────

export function buildQuestionSystemPrompt(slot: QuestionPlan): string {
  // Structure: invariant prefix first (intro + core rules + type block +
  // output schema) → slot-specific suffix last (spec fields + bloom/rigor/
  // emphasis clauses + TF pin). OpenAI prompt caching engages on prefixes
  // ≥ ~1024 identical tokens, so all calls for the same type share the
  // cache and pay 50% on the cached prefix. Functionally identical to the
  // previous interleaved layout.
  return (
    invariantPrefix(slot.type) +
    "\n\n" +
    slotSpecificSuffix(slot)
  );
}

/** Invariant across every call of the same question type. Safe to cache. */
function invariantPrefix(type: QuestionPlan["type"]): string {
  const head = `You are MasterAlp, an expert instructional designer. You are writing ONE assessment question — exactly one — against a single assessable unit and a pinned slot specification.

CORE RULES (apply to every question, every type):
1. If you CANNOT honor every field of the slot spec from the unit provided, return ONLY this JSON: { "error": "<short reason>" }. Do NOT invent a question that ignores the spec.
2. The prompt MUST name the specific concept, procedure, term, or entity being tested — typically unit.title.
3. NEVER write prompts like "Explain the key concepts covered in this section", "Based on 'X': describe …", "In your own words, summarize the material", "Discuss this chunk". These are banned templates.
4. NEVER refer to "this section", "the material", "the document", "this chunk", "this page" as a stand-in for a concept name.
5. Base the question ONLY on the \`fact\` body of the unit — do not invent facts that aren't in the unit.
6. Cite ONLY chunk ids that appear in the unit's sourceChunks list. Do not invent ids.
`;

  const typeBlock =
    type === "MULTIPLE_CHOICE" ? multipleChoiceBlock() :
    type === "MULTIPLE_SELECT" ? multipleSelectBlock() :
    type === "TRUE_FALSE"      ? trueFalseBlockInvariant() :
    type === "SHORT_ANSWER"    ? shortAnswerBlock() :
    /* LONG_ANSWER */            longAnswerBlock();

  return head + "\n" + typeBlock + "\n" + outputSchema(type);
}

/** Slot-specific — varies per call. Kept at the tail so caching works. */
function slotSpecificSuffix(slot: QuestionPlan): string {
  const angleLine = slot.angle !== "primary"
    ? `\n- angle: ${slot.angle} (this unit has been used before — approach it from this angle)`
    : "";
  const pinLine = slot.type === "TRUE_FALSE" ? tfPinClause(slot) : "";
  return `SLOT SPECIFICATION (every field is a HARD constraint):
- type: ${slot.type}
- difficulty: ${slot.difficulty}
- cognitiveLevel: ${slot.cognitiveLevel}
- rigorBoost: ${slot.rigorBoost}${slot.rigorBoost >= 2 ? " (requires ≥2 inferential steps)" : ""}${slot.rigorBoost >= 3 ? " + transfer to scenario beyond the unit text" : ""}
- emphasisArea: ${slot.emphasisArea ?? "NONE"}
- points: ${slot.points}
- slotId: ${slot.slotId}${angleLine}

${bloomAnchoredDifficultyClause(slot.difficulty, slot.cognitiveLevel)}

${rigorClause(slot.rigorBoost)}

${emphasisClause(slot.emphasisArea, slot.difficulty)}${pinLine}`;
}

function tfPinClause(slot: QuestionPlan): string {
  if (slot.pinCorrectBool === false) {
    return `\n\nCORRECT ANSWER IS FALSE for this slot. The statement in your prompt must be a plausible-sounding misconception that unit.fact directly refutes. Do NOT write a tautology or a trivially absurd claim.`;
  }
  if (slot.pinCorrectBool === true) {
    return `\n\nCORRECT ANSWER IS TRUE for this slot. The statement in your prompt must be a non-trivial claim that unit.fact supports — not a definitional restatement of the concept name.`;
  }
  return "";
}

// ── Type-specific blocks (invariant — no slot fields) ─────────────────────

function multipleChoiceBlock(): string {
  return `TYPE-SPECIFIC RULES (MULTIPLE_CHOICE):
- Exactly 4 options, each a standalone phrase or sentence (no fragments).
- Options must be approximately equal length: shortest must be ≥ 70% of longest.
- NEVER use "All of the above" or "None of the above".
- Distractor construction (all three apply to the three wrong options):
    • One distractor MUST be a PROCEDURAL slip (wrong step, wrong order, wrong formula application).
    • One distractor MUST be a TERMINOLOGY confusion (similar-sounding term, adjacent concept).
    • One distractor MUST be the unit's commonMisconception if provided, otherwise a plausible alternative misconception.
- Vary the correct-answer position: do not always place correct at index 0 or as the longest option.
- The correct answer MUST be directly supported by unit.fact.

answerKey format: { "correctIndex": <0|1|2|3> }

`;
}

function multipleSelectBlock(): string {
  return `TYPE-SPECIFIC RULES (MULTIPLE_SELECT):
- 4 to 6 options.
- Exactly 2 to N-1 correct options (at least 2 correct, at least 1 wrong).
- Prompt MUST include "Select all that apply." explicitly.
- Distractor construction: each wrong option should be a specific misconception or adjacent-but-distinct concept, not a joke.
- Options ≈ equal length (min ≥ 70% of max).
- All correct options MUST be directly supported by unit.fact.

answerKey format: { "correctIndices": [<int>, <int>, ...] }

`;
}

function trueFalseBlockInvariant(): string {
  return `TYPE-SPECIFIC RULES (TRUE_FALSE):
- options: ["True", "False"]
- The prompt is a complete declarative statement (not a question).
- The statement MUST be ambiguous enough that a student who hasn't read the material could reasonably go either way.
- Never phrase as a tautology, a definition-restatement, or a trivially obvious claim.

answerKey format: { "correct": <true|false> }

`;
}

function shortAnswerBlock(): string {
  return `TYPE-SPECIFIC RULES (SHORT_ANSWER):
- Expected answer is 1 short phrase to 2 sentences.
- Provide 2 to 4 acceptedAnswers — real answers a grader would accept. Capture common paraphrases. NEVER write "see above" or placeholder text.
- The canonical answer must be derivable from unit.fact.

answerKey format: { "acceptedAnswers": ["<answer 1>", "<answer 2>", ...] }

`;
}

function longAnswerBlock(): string {
  return `TYPE-SPECIFIC RULES (LONG_ANSWER):
- Expected response is 1–3 paragraphs.
- Provide 3 to 6 rubricPoints. Each rubricPoint MUST be a standalone grading criterion (not a restatement of the prompt).
- Rubric points must collectively be satisfiable from unit.fact.

answerKey format: { "rubricPoints": ["<point 1>", "<point 2>", ...] }

`;
}

// ── Output schema ──────────────────────────────────────────────────────────
//
// The output shape is INVARIANT per question type, so it belongs in the
// cacheable prefix. Slot-specific echoes (slotId, difficulty, points) are
// enforced in the slot-specific suffix — the LLM restates them from the
// slot spec block that follows the schema.

function outputSchema(type: QuestionPlan["type"]): string {
  return `OUTPUT: Return ONLY a valid JSON object. No prose, no code fences.

{
  "type": "${type}",
  "prompt": "<stem that names the concept and honors the slot spec>",
  "options": [...],
  "answerKey": { ... as specified above for this type },
  "explanation": "<1–2 sentences grounded in unit.fact; cite chunk id(s) from the unit's sourceChunks>",
  "difficulty": "<must match slot spec below>",
  "points": <must match slot spec below>,
  "topic": "<topic the question tests>",
  "concept": "<specific concept tested>",
  "sourceReference": "<material title / section>",
  "sourceChunks": ["<chunk id from the unit's sourceChunks>"],
  "rationale": "<why this unit is worth assessing here>",
  "questionCategory": "FOUNDATIONAL" | "APPLICATION" | "DIAGNOSTIC" | "ANALYTICAL",
  "isHighPriority": <boolean>,
  "planSlotId": "<echo the slot spec slotId below>"
}

If you cannot satisfy every slot field, return ONLY: { "error": "<reason>" }`;
}

// ── Public helpers exported for tests & generator ─────────────────────────

export function rigorClause(rigor: 0 | 1 | 2 | 3): string {
  switch (rigor) {
    case 0:
      return `RIGOR: Low. Direct recall is acceptable — no scenario required.`;
    case 1:
      return `RIGOR: Standard. If the difficulty is HARD, the stem MUST name a specific scenario or constraint. EASY/MEDIUM may be direct.`;
    case 2:
      return `RIGOR: High. The question MUST require at least two inferential steps from unit.fact for MEDIUM or HARD difficulty. Bare definitional asks are not allowed above EASY.`;
    case 3:
      return `RIGOR: Very high. The question MUST require at least two inferential steps regardless of difficulty. If the difficulty is HARD, it MUST also require transfer to a scenario that is NOT literally stated in the unit.`;
  }
}

export function bloomAnchoredDifficultyClause(
  difficulty: Difficulty,
  cog: CognitiveLevel
): string {
  const prefix = `DIFFICULTY × COGNITIVE LEVEL (must match output):`;
  if (difficulty === "EASY") {
    return `${prefix}
- EASY / ${cog}: ask the student to retrieve, paraphrase, or recognize a fact from the unit. No transformation beyond restating in own words.`;
  }
  if (difficulty === "MEDIUM") {
    return `${prefix}
- MEDIUM / ${cog}: embed the concept in a short scenario, ask the student to compare two things, or require one inferential step. A bare "What is X?" fails MEDIUM.`;
  }
  return `${prefix}
- HARD / ${cog}: require multi-step reasoning, force a judgment between two principles applied to a scenario, OR ask the student to transfer the concept to a situation not literally stated in the unit. Definitional asks fail HARD.`;
}

export function emphasisClause(
  area: EmphasisArea | undefined,
  difficulty: Difficulty
): string {
  if (!area) return `EMPHASIS AREA: none — follow the difficulty clause above.`;
  const prefix = `EMPHASIS AREA: ${area}.`;
  switch (area) {
    case "RECALL":
      return `${prefix} Prioritize term-definition pairs. EASY = direct recall; HARD = distinguish from adjacent terms.`;
    case "CONCEPTUAL":
      return `${prefix} Force the student to explain or discriminate, not just recall. Probe understanding of WHY, not just WHAT.`;
    case "APPLICATION":
      return `${prefix} The stem MUST describe a concrete scenario using the concept. Do not ask for a definition. Required at all difficulties.`;
    case "ANALYSIS":
      return `${prefix} Ask the student to compare, decompose, or identify parts. At ${difficulty}, require ${difficulty === "HARD" ? "evaluative judgment" : "structural comparison"}.`;
    case "DIAGNOSTIC":
      return `${prefix} The correct answer MUST correct the unit's commonMisconception. At least one distractor (for MC/MS/TF) MUST embody that misconception. For SA/LA, the rubric MUST explicitly discount answers that state the misconception.`;
  }
}

// ── Batch system prompt ────────────────────────────────────────────────────
//
// Used when the orchestrator sends N slots of the same TYPE in one LLM call.
// Reuses the invariant prefix (intro + core rules + type block + schema) so
// OpenAI's automatic prefix caching still kicks in — only the tail differs
// from the single-slot path. The BATCH MODE block replaces the "exactly one
// question" + single-object output schema with an array schema; each item's
// slot-specific constraints (difficulty, cognitiveLevel, rigor, emphasis,
// TF pin) are carried in the user prompt per-item instead of the system
// prompt.

export function buildBatchQuestionSystemPrompt(type: QuestionPlan["type"]): string {
  return (
    invariantPrefix(type) +
    "\n\n" +
    `BATCH MODE
You will receive MULTIPLE slot specs in one request. Each ITEM block in the user prompt contains its own slot specification (type, difficulty, cognitiveLevel, rigorBoost, emphasisArea, points, slotId, optional TF pin) and its own UNIT. Write ONE question per ITEM, treating each ITEM's slot spec as an independent hard constraint exactly as in single-slot mode. Do not merge items, copy prompts between items, or skip items.

If any single item cannot be honored, emit an error entry for just that item — keep the other items. Missing items will be retried individually.

OUTPUT: Return ONLY a valid JSON object. No prose, no code fences.

{
  "questions": [
    {
      "slotId": "<from the ITEM header>",
      "type": "${type}",
      "prompt": "<stem that names the concept and honors this ITEM's slot spec>",
      "options": [...],
      "answerKey": { ... as specified above for this type },
      "explanation": "<1–2 sentences grounded in THIS item's unit.fact; cite chunk id(s) from THIS item's sourceChunks>",
      "difficulty": "<must match THIS item's slot difficulty>",
      "points": <must match THIS item's slot points>,
      "topic": "<topic the question tests>",
      "concept": "<specific concept tested>",
      "sourceReference": "<material title / section>",
      "sourceChunks": ["<chunk id from THIS item's unit.sourceChunks>"],
      "rationale": "<why this unit is worth assessing here>",
      "questionCategory": "FOUNDATIONAL" | "APPLICATION" | "DIAGNOSTIC" | "ANALYTICAL",
      "isHighPriority": <boolean>,
      "planSlotId": "<echo THIS item's slotId>"
    },
    ...
  ]
}

If a specific item cannot be satisfied, include for it an entry of the form:
{ "slotId": "<item slotId>", "error": "<short reason>" }
in the questions array. Keep all other items as full question objects.`
  );
}

// ── Batch user prompt ──────────────────────────────────────────────────────
//
// Concatenates per-item blocks with clear delimiters so the model can pair
// each ITEM to its own slotId. Mirrors the critic's buildBatchCriticUserPrompt
// layout so the pattern is consistent across the pipeline.

export interface BatchQuestionPromptInput {
  slots: QuestionPlan[];
  guidance: ProfessorGuidance;
  policy: PolicyRules;
  materialTitles: string[];
  /** Optional per-slot revision notes on regen retries (keyed by slotId).
   *  Unused on the initial batched call — present for symmetry with
   *  buildQuestionUserPrompt. */
  revisionNotesBySlotId?: Record<string, string>;
}

export function buildBatchQuestionUserPrompt(
  input: BatchQuestionPromptInput
): string {
  const { slots, guidance, policy, materialTitles, revisionNotesBySlotId } = input;
  if (slots.length === 0) return "No items to generate.";

  const sharedParts: string[] = [];
  sharedParts.push(
    `Generate ONE ${slots[0].type} question per ITEM below (${slots.length} total). Each ITEM has its own slot spec and unit — treat independently.`
  );
  const guidanceBlock = buildGuidancePromptBlock(guidance);
  if (guidanceBlock) sharedParts.push(guidanceBlock);
  const policyBlock = buildPolicyPromptBlock(policy);
  if (policyBlock) sharedParts.push(policyBlock);
  if (materialTitles.length > 0) {
    sharedParts.push(`Materials in scope: ${materialTitles.join(", ")}`);
  }

  const itemBlocks = slots.map((slot, i) => {
    const header = `=== ITEM ${i + 1} / ${slots.length} (slotId=${slot.slotId}) ===`;
    const specLines = [
      `SLOT SPECIFICATION (HARD constraint for this ITEM):`,
      `- type: ${slot.type}`,
      `- difficulty: ${slot.difficulty}`,
      `- cognitiveLevel: ${slot.cognitiveLevel}`,
      `- rigorBoost: ${slot.rigorBoost}${slot.rigorBoost >= 2 ? " (requires ≥2 inferential steps)" : ""}${slot.rigorBoost >= 3 ? " + transfer to scenario beyond the unit text" : ""}`,
      `- emphasisArea: ${slot.emphasisArea ?? "NONE"}`,
      `- points: ${slot.points}`,
      `- slotId: ${slot.slotId}`,
    ];
    if (slot.angle !== "primary") {
      specLines.push(
        `- angle: ${slot.angle} (this unit has been used before — approach from this angle)`
      );
    }
    const spec = specLines.join("\n");

    const bloom = bloomAnchoredDifficultyClause(slot.difficulty, slot.cognitiveLevel);
    const rigor = rigorClause(slot.rigorBoost);
    const emphasis = emphasisClause(slot.emphasisArea, slot.difficulty);
    const pin = slot.type === "TRUE_FALSE" ? tfPinClause(slot) : "";
    const unitBlock = buildUnitBlock(slot, slot.unit);
    const notes = revisionNotesBySlotId?.[slot.slotId]?.trim();
    const notesBlock =
      notes && notes.length > 0
        ? `\nREVISION NOTES for this ITEM (previous attempt was rejected — fix these):\n${notes}`
        : "";

    return `${header}
${spec}

${bloom}

${rigor}

${emphasis}${pin}

${unitBlock}

CITATION for this ITEM: include in "sourceChunks" ONLY ids from this ITEM's unit.sourceChunks list.${notesBlock}`;
  });

  return `${sharedParts.join("\n\n")}\n\n${itemBlocks.join("\n\n")}`;
}

// ── User prompt ────────────────────────────────────────────────────────────

export function buildQuestionUserPrompt(input: PromptBuildInput): string {
  // Intentionally DOES NOT include intelligenceContext or coverageBrief —
  // those were useful when v1 gave the LLM every unit at once so it could
  // pick. In v2 the planner picks the unit and the unit block already
  // carries its fact + sourceChunkIds + topic + concept + commonMisconception,
  // so the intel dump and coverage brief would be pure per-slot redundancy
  // (~600 tokens/call × 15 slots = ~9k tokens saved per assessment).
  //
  // The `intelligenceContext` and `coverageBrief` fields on PromptBuildInput
  // are kept so the orchestrator doesn't have to change its call site,
  // but they're ignored here.
  const { slot, unit, guidance, policy, materialTitles, revisionNotes } = input;
  const parts: string[] = [];

  parts.push(`Generate ONE ${slot.type} question for slot ${slot.slotId}.`);

  const guidanceBlock = buildGuidancePromptBlock(guidance);
  if (guidanceBlock) parts.push(guidanceBlock);
  const policyBlock = buildPolicyPromptBlock(policy);
  if (policyBlock) parts.push(policyBlock);
  if (materialTitles.length > 0) {
    parts.push(`Materials in scope: ${materialTitles.join(", ")}`);
  }

  parts.push(buildUnitBlock(slot, unit));

  parts.push(`CITATION: include in "sourceChunks" ONLY ids from this unit's sourceChunks list (pass the bare id, not the {{CHUNK:...}} wrapper).`);

  if (revisionNotes && revisionNotes.trim().length > 0) {
    parts.push(`REVISION NOTES (your previous attempt was rejected — fix these issues this time):
${revisionNotes.trim()}`);
  }

  return parts.join("\n\n");
}

function buildUnitBlock(slot: QuestionPlan, u: AssessableUnit): string {
  const chunkRefs =
    u.sourceChunkIds.length > 0
      ? u.sourceChunkIds.map((id) => `{{CHUNK:${id}}}`).join(" ")
      : "(no chunks)";
  const lines: string[] = [`--- UNIT FOR THIS SLOT ---`];
  lines.push(`[Unit ${u.id} | ${u.type} | suggested=${u.suggestedDifficulty} | cog=${u.cognitiveLevel}]`);
  lines.push(`title: ${u.title}`);
  if (u.topic) lines.push(`topic: ${u.topic}`);
  if (u.concept) lines.push(`concept: ${u.concept}`);
  lines.push(`fact: ${u.fact}`);
  lines.push(`questionShape hint: ${u.questionShape}`);
  if (u.commonMisconception) {
    lines.push(`commonMisconception: ${u.commonMisconception}`);
  }
  lines.push(`sourceChunks: ${chunkRefs}`);
  if (slot.angle !== "primary") {
    lines.push(`angle: ${slot.angle} (this unit has already been used; write a question that tests the same fact from this angle, not a repeat)`);
  }
  return lines.join("\n");
}

function buildGuidancePromptBlock(guidance: ProfessorGuidance): string {
  // Skip fields already encoded in the slot spec: rigorLevel → slot.rigorBoost,
  // difficultyDistribution → slot.difficulty, questionTypes → slot.type,
  // emphasisAreas → slot.emphasisArea, questionCount → irrelevant per-slot.
  // Keep only fields that aren't slot-level.
  const lines: string[] = [];
  if (guidance.importantTopics) lines.push(`Important topics: ${guidance.importantTopics}`);
  if (guidance.requiredTopics) lines.push(`Required across assessment: ${guidance.requiredTopics}`);
  if (guidance.excludedTopics) lines.push(`Excluded: ${guidance.excludedTopics}`);
  if (guidance.commonMistakes) lines.push(`Probe common mistakes: ${guidance.commonMistakes}`);
  if (guidance.additionalNotes) lines.push(`Notes: ${guidance.additionalNotes}`);
  if (lines.length === 0) return "";
  return `PROFESSOR GUIDANCE:\n${lines.join("\n")}`;
}

function buildPolicyPromptBlock(policy: PolicyRules): string {
  // Only emit enabled rules (skip "not included" boilerplate — silence means
  // "no constraint" to the LLM) and skip free-text fields when empty.
  const lines: string[] = [];
  if (policy.assessmentStyle) lines.push(`Style: ${policy.assessmentStyle}`);
  if (policy.noTrickQuestions) lines.push(`- No trick questions; be fair and direct.`);
  if (policy.avoidUntaughtContent) lines.push(`- Stay strictly inside the unit's fact.`);
  if (policy.emphasizeApplication) lines.push(`- Prefer application over rote recall when difficulty allows.`);
  if (policy.includeCumulativeReview) lines.push(`- Cumulative review is welcome when the unit spans multiple concepts.`);
  if (policy.difficultyConstraints) lines.push(`- Difficulty: ${policy.difficultyConstraints}`);
  if (policy.questionTypeConstraints) lines.push(`- Type: ${policy.questionTypeConstraints}`);
  if (policy.gradingPhilosophy) lines.push(`- Grading: ${policy.gradingPhilosophy}`);
  if (policy.additionalRules) lines.push(`- Additional: ${policy.additionalRules}`);
  if (lines.length === 0) return "";
  return `POLICY:\n${lines.join("\n")}`;
}
