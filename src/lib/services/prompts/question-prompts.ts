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
  const shared = sharedHeader(slot);
  switch (slot.type) {
    case "MULTIPLE_CHOICE":
      return shared + multipleChoiceBlock(slot) + sharedFooter(slot);
    case "MULTIPLE_SELECT":
      return shared + multipleSelectBlock(slot) + sharedFooter(slot);
    case "TRUE_FALSE":
      return shared + trueFalseBlock(slot) + sharedFooter(slot);
    case "SHORT_ANSWER":
      return shared + shortAnswerBlock(slot) + sharedFooter(slot);
    case "LONG_ANSWER":
      return shared + longAnswerBlock(slot) + sharedFooter(slot);
  }
}

function sharedHeader(slot: QuestionPlan): string {
  return `You are Atlas, an expert instructional designer. You are writing ONE assessment question — exactly one — against a single assessable unit and a pinned slot specification.

SLOT SPECIFICATION (every field is a HARD constraint):
- type: ${slot.type}
- difficulty: ${slot.difficulty}
- cognitiveLevel: ${slot.cognitiveLevel}
- rigorBoost: ${slot.rigorBoost}${slot.rigorBoost >= 2 ? " (requires ≥2 inferential steps)" : ""}${slot.rigorBoost >= 3 ? " + transfer to scenario beyond the unit text" : ""}
- emphasisArea: ${slot.emphasisArea ?? "NONE"}
- points: ${slot.points}
- slotId: ${slot.slotId}
${slot.angle !== "primary" ? `- angle: ${slot.angle} (this unit has been used before — approach it from this angle)\n` : ""}
RULES:
1. If you CANNOT honor every field of the slot spec from the unit provided, return ONLY this JSON: { "error": "<short reason>" }. Do NOT invent a question that ignores the spec.
2. The prompt MUST name the specific concept, procedure, term, or entity being tested — typically unit.title.
3. NEVER write prompts like "Explain the key concepts covered in this section", "Based on 'X': describe …", "In your own words, summarize the material", "Discuss this chunk". These are banned templates.
4. NEVER refer to "this section", "the material", "the document", "this chunk", "this page" as a stand-in for a concept name.
5. Base the question ONLY on the \`fact\` body of the unit — do not invent facts that aren't in the unit.
6. Cite ONLY chunk ids that appear in the unit's sourceChunks list. Do not invent ids.

${bloomAnchoredDifficultyClause(slot.difficulty, slot.cognitiveLevel)}

${rigorClause(slot.rigorBoost)}

${emphasisClause(slot.emphasisArea, slot.difficulty)}

`;
}

// ── Type-specific blocks ───────────────────────────────────────────────────

function multipleChoiceBlock(_slot: QuestionPlan): string {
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

function multipleSelectBlock(_slot: QuestionPlan): string {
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

function trueFalseBlock(slot: QuestionPlan): string {
  const pin = slot.pinCorrectBool === false
    ? `\n- CORRECT ANSWER IS FALSE. The statement in your prompt must be a plausible-sounding misconception that unit.fact directly refutes. Do NOT write a tautology or a trivially absurd claim.`
    : slot.pinCorrectBool === true
    ? `\n- CORRECT ANSWER IS TRUE. The statement in your prompt must be a non-trivial claim that unit.fact supports — not a definitional restatement of the concept name.`
    : "";
  return `TYPE-SPECIFIC RULES (TRUE_FALSE):
- options: ["True", "False"]
- The prompt is a complete declarative statement (not a question).
- The statement MUST be ambiguous enough that a student who hasn't read the material could reasonably go either way.${pin}
- Never phrase as a tautology, a definition-restatement, or a trivially obvious claim.

answerKey format: { "correct": <true|false> }

`;
}

function shortAnswerBlock(_slot: QuestionPlan): string {
  return `TYPE-SPECIFIC RULES (SHORT_ANSWER):
- Expected answer is 1 short phrase to 2 sentences.
- Provide 2 to 4 acceptedAnswers — real answers a grader would accept. Capture common paraphrases. NEVER write "see above" or placeholder text.
- The canonical answer must be derivable from unit.fact.

answerKey format: { "acceptedAnswers": ["<answer 1>", "<answer 2>", ...] }

`;
}

function longAnswerBlock(_slot: QuestionPlan): string {
  return `TYPE-SPECIFIC RULES (LONG_ANSWER):
- Expected response is 1–3 paragraphs.
- Provide 3 to 6 rubricPoints. Each rubricPoint MUST be a standalone grading criterion (not a restatement of the prompt).
- Rubric points must collectively be satisfiable from unit.fact.

answerKey format: { "rubricPoints": ["<point 1>", "<point 2>", ...] }

`;
}

// ── Shared footer ──────────────────────────────────────────────────────────

function sharedFooter(slot: QuestionPlan): string {
  return `OUTPUT: Return ONLY a valid JSON object. No prose, no code fences.

{
  "type": "${slot.type}",
  "prompt": "<stem that names the concept and honors the slot spec>",
  "options": [...],
  "answerKey": { ... as specified above for this type },
  "explanation": "<1–2 sentences grounded in unit.fact; cite chunk id(s) from the unit's sourceChunks>",
  "difficulty": "${slot.difficulty}",
  "points": ${slot.points},
  "topic": "<topic the question tests>",
  "concept": "<specific concept tested>",
  "sourceReference": "<material title / section>",
  "sourceChunks": ["<chunk id from the unit's sourceChunks>"],
  "rationale": "<why this unit is worth assessing here>",
  "questionCategory": "FOUNDATIONAL" | "APPLICATION" | "DIAGNOSTIC" | "ANALYTICAL",
  "isHighPriority": <boolean>,
  "planSlotId": "${slot.slotId}"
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

// ── User prompt ────────────────────────────────────────────────────────────

export function buildQuestionUserPrompt(input: PromptBuildInput): string {
  const { slot, unit, guidance, policy, intelligenceContext, coverageBrief, materialTitles, revisionNotes } = input;
  const parts: string[] = [];

  parts.push(`Generate ONE ${slot.type} question for slot ${slot.slotId}.`);

  parts.push(buildGuidancePromptBlock(guidance));
  parts.push(buildPolicyPromptBlock(policy));
  if (materialTitles.length > 0) {
    parts.push(`Materials in scope: ${materialTitles.join(", ")}`);
  }
  if (intelligenceContext) parts.push(intelligenceContext);
  if (coverageBrief) parts.push(coverageBrief);

  parts.push(buildUnitBlock(slot, unit));

  parts.push(`CITATION RULES:
- Include in "sourceChunks" ONLY ids from this unit's sourceChunks list (format: {{CHUNK:<id>}} in the block above; pass the bare id in the JSON).
- Never emit a question whose prompt says "this section", "the material", "based on X:", or asks to "explain the key concepts covered". These are banned templates.
- The prompt MUST name the specific concept, procedure, term, or entity being tested.
- Base the question ONLY on the unit.fact body.`);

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
  const lines: string[] = [`--- PROFESSOR GUIDANCE ---`];
  if (guidance.importantTopics) lines.push(`Important topics: ${guidance.importantTopics}`);
  if (guidance.requiredTopics) lines.push(`Required topics (must be covered across assessment): ${guidance.requiredTopics}`);
  if (guidance.excludedTopics) lines.push(`Excluded topics: ${guidance.excludedTopics}`);
  if (guidance.emphasisAreas?.length > 0) lines.push(`Emphasis areas: ${guidance.emphasisAreas.join(", ")}`);
  if (guidance.commonMistakes) lines.push(`Common student mistakes to probe: ${guidance.commonMistakes}`);
  if (guidance.additionalNotes) lines.push(`Additional notes: ${guidance.additionalNotes}`);
  lines.push(`Rigor level: ${guidance.rigorLevel}`);
  lines.push(`Difficulty distribution (assessment-wide): ${guidance.difficultyDistribution}`);
  return lines.join("\n");
}

function buildPolicyPromptBlock(policy: PolicyRules): string {
  const lines: string[] = [`--- ASSESSMENT POLICY ---`];
  if (policy.assessmentStyle) lines.push(`Style: ${policy.assessmentStyle}`);
  if (policy.noTrickQuestions) lines.push(`- No trick questions — every question must be fair and direct.`);
  if (policy.avoidUntaughtContent) lines.push(`- Test ONLY content present in the unit; do not include material not in the unit.`);
  if (policy.alignToSyllabus) lines.push(`- Stay aligned to the course's natural topic progression.`);
  if (policy.emphasizeApplication) lines.push(`- Prefer application/understanding over rote recall when consistent with difficulty.`);
  if (policy.includeCumulativeReview) lines.push(`- Cumulative review is welcome when the unit touches multiple concepts.`);
  else lines.push(`- Keep focus on the single unit; do not cross-reference other topics.`);
  if (policy.difficultyConstraints) lines.push(`- Difficulty constraint: ${policy.difficultyConstraints}`);
  if (policy.questionTypeConstraints) lines.push(`- Question type constraint: ${policy.questionTypeConstraints}`);
  if (policy.gradingPhilosophy) lines.push(`- Grading philosophy: ${policy.gradingPhilosophy}`);
  if (policy.additionalRules) lines.push(`- Additional rules: ${policy.additionalRules}`);
  return lines.join("\n");
}
