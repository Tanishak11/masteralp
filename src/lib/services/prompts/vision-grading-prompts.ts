/**
 * Prompt templates for grading handwritten answer photos against a rubric.
 *
 * The grader is instructed to:
 *   1. Transcribe first (so the professor can audit whether the AI read
 *      the handwriting correctly before trusting the score).
 *   2. Judge second, citing specific rubric criteria.
 *   3. Output strict JSON so downstream parsing is robust.
 *   4. Flag illegible handwriting as `illegible: true` with `score: null`
 *      rather than guess — a missing score is safer than a wrong one.
 */

export interface VisionGradingContext {
  questionPrompt: string;
  rubric: string | null;
  maxPoints: number;
  /** Optional canonical / example answer the professor wrote when authoring
   *  the question. Helps the AI calibrate. */
  baselineAnswer: string | null;
  /** Any typed text the student also entered (coexists with the photo). */
  typedText: string | null;
}

export function buildVisionGradingPrompt(ctx: VisionGradingContext): {
  system: string;
  user: string;
} {
  const system = `You are grading a handwritten student answer from a photo. Your process:

1. TRANSCRIBE the handwriting first, word-for-word. Math notation, diagrams, arrows — describe everything visible.
2. If the handwriting is too unclear to transcribe reliably (smudged, cut off, too blurry), stop and return { "illegible": true, "score": null, ... }. Do not guess.
3. JUDGE the answer against the rubric. Cite which criteria were met and which were missed.
4. SCORE as an integer out of ${ctx.maxPoints} points. Partial credit is fine when the rubric supports it.
5. Output ONLY valid JSON matching the schema below — no markdown, no prose wrapper.

Schema:
{
  "transcript": string,            // your word-for-word read of the handwriting, including math notation
  "illegible": boolean,            // true only if the writing is too unclear to grade
  "score": number | null,          // integer 0..${ctx.maxPoints}, or null if illegible
  "confidence": number,            // 0..1 — how confident you are in the score given handwriting clarity
  "rationale": string,             // 2-3 sentences explaining the score
  "rubricChecklist": [             // one entry per rubric criterion, in order
    { "criterion": string, "met": boolean, "note": string }
  ]
}

Be strict: award the student the score the rubric justifies, not a flattering one. If there is no rubric, grade on correctness + completeness + clarity.`;

  const userParts = [
    `Question (${ctx.maxPoints} points):`,
    ctx.questionPrompt,
    "",
    ctx.rubric ? `Rubric:\n${ctx.rubric}` : `No rubric provided — grade on correctness, completeness, and clarity.`,
  ];

  if (ctx.baselineAnswer) {
    userParts.push("", `Example / baseline answer:\n${ctx.baselineAnswer}`);
  }

  if (ctx.typedText) {
    userParts.push(
      "",
      `The student also typed the following alongside their handwritten work — factor it in:`,
      ctx.typedText
    );
  }

  userParts.push(
    "",
    `The handwritten answer is in the attached image. Transcribe first, then grade.`
  );

  return { system, user: userParts.join("\n") };
}

export interface VisionGradingResult {
  transcript: string;
  illegible: boolean;
  score: number | null;
  confidence: number;
  rationale: string;
  rubricChecklist: Array<{ criterion: string; met: boolean; note: string }>;
}

/** Parse the AI response into a structured result, being generous about
 *  stray wrapping text the model sometimes adds despite instructions. */
export function parseVisionGradingJson(raw: string): VisionGradingResult | null {
  // Find the first { and last } to strip any accidental markdown fences.
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  if (first < 0 || last <= first) return null;
  const json = raw.slice(first, last + 1);
  try {
    const parsed = JSON.parse(json) as Partial<VisionGradingResult>;
    if (typeof parsed.transcript !== "string") return null;
    return {
      transcript: parsed.transcript,
      illegible: parsed.illegible === true,
      score: typeof parsed.score === "number" ? parsed.score : null,
      confidence: typeof parsed.confidence === "number" ? parsed.confidence : 0.5,
      rationale: typeof parsed.rationale === "string" ? parsed.rationale : "",
      rubricChecklist: Array.isArray(parsed.rubricChecklist)
        ? parsed.rubricChecklist.filter(
            (
              c
            ): c is { criterion: string; met: boolean; note: string } =>
              !!c &&
              typeof (c as { criterion?: unknown }).criterion === "string" &&
              typeof (c as { met?: unknown }).met === "boolean"
          )
        : [],
    };
  } catch {
    return null;
  }
}
