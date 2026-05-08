/**
 * Phase 11 — Vision Tutor (interactive analysis).
 *
 * The companion to `ai-grading-vision.ts`: that flow runs after a
 * student submits an assessment and writes scores onto AttemptResponse.
 * This flow is *interactive* — the student photographs work mid-session
 * (Question phase), mid-tutor-chat (paperclip attach), or in homework
 * mode (`/student/courses/[id]/mastery-path/homework`), and Atlas
 * responds with a line-by-line diagnostic that attributes each line to
 * a course concept.
 *
 * Single provider for now (Gemini multimodal); the OpenAI 4o-vision path
 * stays in `ai-grading-vision.ts` for the assessment surface where
 * rubric-graded scoring is more mature.
 */

import { z } from "zod/v4";
import { logger } from "@/lib/logger";
import { GeminiProvider } from "@/lib/ai/gemini";

export const visionAnalysisModeSchema = z.enum([
  "diagnose",
  "transcribe",
  "grade",
]);
export type VisionAnalysisMode = z.infer<typeof visionAnalysisModeSchema>;

export const visionDiagnosisSchema = z.object({
  lineByLineDiagnosis: z
    .array(
      z.object({
        /// e.g. "1-3", "5", "10-12". Free-text so the model can refer
        /// to the student's own line numbering when present.
        lineRange: z.string().max(40),
        /// Verbatim transcription of the student's own writing for
        /// these lines. Helps the student re-read what Atlas saw.
        content: z.string().max(800),
        /// Concept names this line touches. Resolved to ids by the
        /// route post-process when the names match the course catalog.
        conceptNames: z.array(z.string().max(120)).max(5).default([]),
        verdict: z.enum([
          "correct",
          "minor_slip",
          "conceptual_error",
          "missing_step",
          "unclear",
        ]),
        /// Short, kind, specific. Suggested fix or next thought to
        /// prod the student forward without giving the answer outright.
        suggestion: z.string().max(280).nullable(),
      }),
    )
    .min(1)
    .max(20),
  overallVerdict: z.enum([
    "complete_correct",
    "mostly_correct_minor",
    "mixed",
    "off_track",
    "unreadable",
  ]),
  suggestedNextStep: z.string().max(280).nullable(),
  /// Self-reported confidence the analysis matches what the student
  /// actually wrote. Below 0.5 the UI surfaces "Atlas wasn't sure;
  /// retake the photo or describe what you tried."
  confidence: z.number().min(0).max(1),
});

export type VisionDiagnosis = z.infer<typeof visionDiagnosisSchema>;

export type VisionAnalysisInput = {
  imageBase64: string;
  imageMimeType: string;
  mode: VisionAnalysisMode;
  /// Free-text describing the prompt the student is solving. Prevents
  /// "Atlas grades random whiteboard scribbles" failure modes.
  taskDescription: string;
  /// Optional concept name to bias the model's attribution. The route
  /// resolves this from `conceptHintId` before calling.
  conceptHintName?: string | null;
  /// Forwarded to ai-usage-tracker for /ops/ai-spend attribution.
  usageContext: {
    feature: string;
    userId: string;
    courseId: string;
    universityId?: string | null;
  };
};

const SYSTEM_PROMPT = `You are Atlas's Vision Tutor — diagnose a student's photographed work line by line.

Be specific and kind. Avoid generic praise; avoid generic scolding. If you can't read a line, say so — don't guess.

Output a single JSON object matching the schema. No prose, no markdown fence.

For each line range:
- lineRange: a string identifying the lines (e.g. "1-3", "5"); use the student's numbering if visible.
- content: transcribe the student's own writing for those lines (≤ 800 chars).
- conceptNames: 0-5 short names of course concepts the line touches.
- verdict: "correct" | "minor_slip" | "conceptual_error" | "missing_step" | "unclear"
- suggestion: ≤ 280 chars; null when the line is correct AND no nudge is helpful.

Overall:
- overallVerdict: pick the dominant pattern across the lines.
- suggestedNextStep: one short sentence for the student's next move (or null).
- confidence: 0..1; below 0.5 means "I'm guessing".

If the photo is blank, off-topic, or the writing is unreadable: lineByLineDiagnosis has one entry with verdict "unclear" and the overallVerdict is "unreadable", confidence ≤ 0.3.`;

/**
 * Run a single vision analysis. Best-effort: returns null on
 * provider errors so the caller can fall through to manual feedback.
 */
export async function analyzeStudentWork(
  args: VisionAnalysisInput,
): Promise<VisionDiagnosis | null> {
  if (!process.env.GEMINI_API_KEY) {
    logger.warn("[vision-grading] GEMINI_API_KEY missing; returning null");
    return null;
  }

  const provider = new GeminiProvider(process.env.GEMINI_API_KEY);
  const userPrompt = buildUserPrompt(args);

  let raw: string | null;
  try {
    raw = await provider.generateText({
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      images: [
        { mimeType: args.imageMimeType, base64Data: args.imageBase64 },
      ],
      json: true,
      usageContext: {
        feature: args.usageContext.feature,
        userId: args.usageContext.userId,
        courseId: args.usageContext.courseId,
        universityId: args.usageContext.universityId ?? undefined,
      },
    });
  } catch (err) {
    logger.error("[vision-grading] generateText threw", {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }

  if (!raw) return null;

  try {
    const parsed = visionDiagnosisSchema.parse(JSON.parse(raw));
    return parsed;
  } catch (err) {
    logger.warn("[vision-grading] response failed schema parse", {
      error: err instanceof Error ? err.message : String(err),
      raw: raw.slice(0, 600),
    });
    return null;
  }
}

function buildUserPrompt(args: VisionAnalysisInput): string {
  const parts: string[] = [];
  parts.push(`Mode: ${args.mode}`);
  parts.push(`Task the student is working on:\n${args.taskDescription}`);
  if (args.conceptHintName) {
    parts.push(`The student says this is about: ${args.conceptHintName}`);
  }
  if (args.mode === "transcribe") {
    parts.push(
      "TRANSCRIBE mode: don't grade. Return one entry per visually-grouped block; verdict='correct'; suggestion=null.",
    );
  } else if (args.mode === "grade") {
    parts.push(
      "GRADE mode: weight conceptual correctness most heavily. suggestedNextStep should describe the single biggest gap.",
    );
  } else {
    parts.push(
      "DIAGNOSE mode: focus on the line where the student went off track. If everything's correct, celebrate briefly and surface a stretch-question idea in suggestedNextStep.",
    );
  }
  return parts.join("\n\n");
}
