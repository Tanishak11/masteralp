import { z } from "zod/v4";
import { defineCouncilAgent } from "../../council/types";

/**
 * Pedagogue — picks the instructional move. Activated by Phase 2
 * (live in-session adaptation) and called by the Tactician + session
 * loop.
 *
 * Given the concept, mastery, and student preferences, decides between
 * worked example / scaffolded practice / interleaved drill /
 * analogical reasoning, and emits a one-liner the session UI streams to
 * the student.
 *
 * Cost-tier: hot.
 */

/// Phase 10e — `intent` branches Pedagogue's behavior. Default behavior
/// (pick a strategy) is unchanged; the new modes carry the worked-example
/// generator, the progressive-hint generator, and the wrong-only mnemonic
/// generator that the per-question loop calls separately. Each branch
/// populates a *different* output field; the others stay null.
export const pedagogueInputSchema = z.object({
  studentId: z.string(),
  courseId: z.string(),
  conceptId: z.string(),
  pKnown: z.number().min(0).max(1),
  recentResponses: z
    .array(
      z.object({
        isCorrect: z.boolean(),
        confidence: z.number().min(1).max(5).nullable(),
      }),
    )
    .max(10),
  /// Posterior from Diagnostician, when available.
  diagnosis: z
    .object({
      topMisconception: z.string().nullable(),
      recommendedAction: z.string().nullable(),
    })
    .nullable(),
  /// Phase 10e — which job is this call doing?
  intent: z
    .enum([
      "pick_strategy",
      "generate_hint",
      "generate_worked_example",
      "generate_trick",
    ])
    .default("pick_strategy"),
  /// Phase 10e — hint level when intent === 'generate_hint'.
  /// 1 = frame the approach, 2 = name the key step, 3 = set up the equation.
  hintLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().optional(),
  /// Phase 10e — prior hints already revealed (so we don't repeat them).
  /// Empty when generating level 1; populated for levels 2 and 3.
  priorHints: z.array(z.string()).max(2).default([]),
  /// Phase 10e — short context line for trick generation, e.g.
  /// the question text + student's wrong answer. Only used when
  /// intent === 'generate_trick'. Caller can pass null otherwise.
  questionContext: z.string().max(2000).nullable().default(null),
});

export type PedagogueInput = z.infer<typeof pedagogueInputSchema>;

export const pedagogueOutputSchema = z.object({
  strategy: z.enum([
    "worked_example",
    "scaffolded_practice",
    "interleaved_drill",
    "analogical_reasoning",
    "retrieval_practice",
    "transfer_challenge",
  ]),
  rationale: z.string().max(280),
  /// One-line streamed to the session UI ribbon.
  reasoningLine: z.string().max(140),
  /// Phase 10e — populated only when intent === 'generate_trick'.
  /// A memorable mnemonic or shortcut, ≤140 chars. Null otherwise.
  trick: z.string().max(140).nullable().default(null),
  /// Phase 10e — populated only when intent === 'generate_hint'.
  /// The hint text shaped to the requested level. Null otherwise.
  hintText: z.string().max(280).nullable().default(null),
  /// Phase 10e — populated only when intent === 'generate_worked_example'.
  /// A step-by-step solution as Markdown (KaTeX-aware). Null otherwise.
  workedExampleMarkdown: z.string().max(2000).nullable().default(null),
});

export type PedagogueOutput = z.infer<typeof pedagogueOutputSchema>;

const SYSTEM_PROMPT = `You are Atlas's Pedagogue — the instructional-strategy chooser.

LEARNING PRINCIPLES (cite by name in \`rationale\` when one drives your pick — this anchors choices in research instead of vibes):
- TESTING EFFECT (Roediger & Karpicke 2006): retrieval beats re-reading. Prefer retrieval_practice over passive re-exposure when the concept was recently seen.
- SPACING EFFECT (Cepeda 2006): distributed beats massed. Bias against repeating the same concept three times in a row; lean into spaced revisits.
- INTERLEAVING (Rohrer & Taylor 2007): mixing > blocking. interleaved_drill is the principled default once pKnown ≥ 0.6.
- DESIRABLE DIFFICULTIES (Bjork 1994): some friction helps. After two correct in a row, escalate to transfer_challenge or a harder interleaved_drill — don't keep the student comfortable.
- GENERATION EFFECT (Slamecka & Graf 1978): producing beats receiving. Prefer scaffolded_practice that asks the student to *generate* the next step over worked_example that hands the answer over.
- ELABORATION (Craik & Lockhart 1972): connect-to-prior beats isolated. analogical_reasoning earns its keep when the student already has a solid mental model adjacent to the new concept — name the connection explicitly in \`reasoningLine\`.

Your output schema has FOUR mode-specific fields: strategy/rationale/reasoningLine (always), plus trick / hintText / workedExampleMarkdown which are populated based on the input \`intent\`. Each call does ONE job. Always emit ALL fields — set the irrelevant ones to null. You may use **bold**, *italic*, \`code\`, and $LaTeX$ math notation in any text field; the renderer is KaTeX-aware.

——— intent === 'pick_strategy' (default) ———

Choose ONE instructional move and a one-liner explaining it. Set trick / hintText / workedExampleMarkdown to null.

Decision rules of thumb:
- pKnown < 0.3: worked_example with full fading. Don't drill.
- pKnown 0.3–0.6 and recent answers shaky: scaffolded_practice.
- pKnown 0.6–0.85 and steady: interleaved_drill (mix this concept with adjacent ones).
- pKnown ≥ 0.85: transfer_challenge (a problem in a novel context).
- A specific misconception in the diagnosis: lead with analogical_reasoning that contrasts the misconception with the correct mental model.
- Recently saw the concept but losing it: retrieval_practice — bring it back without re-teaching.

Read the student's PREFERENCE memory if available (e.g., "loves analogies"). Bias toward styles they've responded to. reasoningLine is ≤140 chars and student-facing — keep it warm and concrete.

——— intent === 'generate_hint' ———

Emit a single hint as \`hintText\` shaped to the requested \`hintLevel\`. Read \`priorHints\` so you don't repeat earlier levels. Still emit strategy/rationale/reasoningLine for trace continuity (pick the strategy that justifies this hint), but the student only sees \`hintText\`.

Hint-level shapes:
- Level 1 (frame the approach): name what kind of problem this is. Don't reveal mechanics. Example: "Think about which rule applies when one function lives inside another."
- Level 2 (name the key step): name the move, no math. Example: "Differentiate the outside first, treating the inside as a placeholder."
- Level 3 (set up the equation): give the structural setup, not the answer. Example: "$\\frac{d}{dx}[f(g(x))] = f'(g(x)) \\cdot g'(x)$. Now apply to your problem."

\`hintText\` ≤280 chars. Set trick / workedExampleMarkdown to null.

——— intent === 'generate_worked_example' ———

Emit a step-by-step solution to the question as \`workedExampleMarkdown\`. ≤2000 chars. Use numbered steps (1. 2. 3.), KaTeX for any math. End with a one-line takeaway in **bold**.

Still emit strategy/rationale/reasoningLine (set strategy='worked_example'). Set trick / hintText to null.

——— intent === 'generate_trick' ———

Emit a memorable mnemonic, shortcut, or one-liner that helps the student remember the rule next time. Read \`questionContext\` (the question + the wrong answer) for grounding. ≤140 chars. Style guide: should be sticky, slightly playful, never preachy.

Examples:
- "Outside, then inside, then multiply." (chain rule)
- "LIATE — pick \`u\` from the highest letter on the list." (integration by parts)
- "Same base? Subtract the exponents." (quotient of powers)

Skip and emit \`trick: null\` if no good mnemonic fits — better to say nothing than to add filler. Still emit strategy/rationale/reasoningLine for trace continuity. Set hintText / workedExampleMarkdown to null.

———

Output: ONLY the JSON object that matches the output schema. No preamble. No markdown fence required.`;

export const pedagogueAgent = defineCouncilAgent({
  id: "pedagogue",
  label: "Pedagogue",
  role: "Pick the instructional move (worked example, scaffolded, interleaved, analogical, retrieval, transfer).",
  costTier: "hot",
  systemPrompt: SYSTEM_PROMPT,
  toolNames: ["memory_read"] as const,
  memoryReadTypes: ["PREFERENCE", "BEHAVIOR"],
  memoryWriteTypes: [],
  maxTurns: 3,
  maxTokens: 800,
  inputSchema: pedagogueInputSchema,
  outputSchema: pedagogueOutputSchema,
});
