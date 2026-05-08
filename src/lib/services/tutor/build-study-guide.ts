import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider } from "@/lib/ai/provider";
import { retrieveChunks, buildSourceContext } from "@/lib/services/retrieval";

/**
 * Pure service for synthesizing a study guide for a single concept.
 *
 * Two callers today:
 *   1. POST /api/student/tutor/[courseId]/guide — the structured Guide UI.
 *   2. The `create_study_guide` tool, dispatched by the master tutor chat
 *      when the student says "make me a study guide on X".
 *
 * The generation logic, prompt, and grounding strategy are identical for
 * both — keeping a single service avoids drift between the two surfaces.
 */

export type GuidePayload = {
  conceptId: string;
  conceptName: string;
  title: string;
  summary: string;
  sections: Array<{ heading: string; body: string }>;
  pitfalls: string[];
  selfCheck: string[];
  citations: Array<{ materialTitle: string; snippet: string }>;
};

export type BuildStudyGuideResult =
  | { ok: true; payload: GuidePayload }
  | { ok: false; reason: "concept_not_found" | "generation_failed" };

const SYSTEM_PROMPT = `You write study guides for a university student preparing for an exam.

Output ONLY valid JSON matching this exact shape:
{
  "title": string,
  "summary": string,
  "sections": [{ "heading": string, "body": string }],
  "pitfalls": string[],
  "selfCheck": string[]
}

Constraints:
- "title": short title for the guide (e.g., "Linked Lists — Study Guide").
- "summary": 2–3 sentences capturing the concept in plain English.
- "sections": 3–5 entries. Each "heading" 2–6 words; each "body" 3–5 sentences explaining one slice deeply.
- "pitfalls": 2–4 short strings — the common mistakes / misconceptions students make.
- "selfCheck": 3–5 short questions a student can use to test themselves (no answers).
- Stay grounded in SOURCE MATERIAL when present. Lean on textbook treatment when not.
- Plain text only inside fields. No markdown syntax (no #, **, -, backticks). The client renders structurally.
- No commentary, no JSON code fence. JSON only.`;

export async function buildStudyGuide(opts: {
  studentId: string;
  courseId: string;
  conceptId: string;
}): Promise<BuildStudyGuideResult> {
  const concept = await db.concept.findUnique({
    where: { id: opts.conceptId },
    select: { id: true, name: true, courseId: true },
  });
  if (!concept || concept.courseId !== opts.courseId) {
    return { ok: false, reason: "concept_not_found" };
  }

  const materials = await db.material.findMany({
    where: { courseId: opts.courseId, processingStatus: "READY", studentUse: true },
    select: { id: true, userId: true },
    take: 25,
  });

  let sourceContext = "";
  let chunkCitations: Array<{ materialTitle: string; snippet: string }> = [];
  if (materials.length > 0) {
    try {
      const chunks = await retrieveChunks({
        materialIds: materials.map((m) => m.id),
        query: concept.name,
        conceptHints: [concept.name],
        topK: 12,
        userId: opts.studentId,
        allowedUserIds: materials.map((m) => m.userId),
      });
      sourceContext = buildSourceContext(chunks, 5000);
      chunkCitations = chunks.slice(0, 6).map((c) => ({
        materialTitle: c.materialTitle,
        snippet: truncate(c.text, 220),
      }));
    } catch (err) {
      logger.warn("buildStudyGuide: retrieval failed; proceeding ungrounded", {
        courseId: opts.courseId,
        conceptId: concept.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const userPrompt =
    `Concept: ${concept.name}\n\n` +
    (sourceContext
      ? `SOURCE MATERIAL (cite from these when relevant):\n${sourceContext}\n\n`
      : "(No course material available — use textbook-standard treatment.)\n\n") +
    "Now produce the JSON.";

  const raw = await getAIProvider().generateText({
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
    maxTokens: 2400,
    temperature: 0.3,
    json: true,
  });

  if (!raw) {
    return { ok: false, reason: "generation_failed" };
  }

  let parsed: {
    title?: string;
    summary?: string;
    sections?: Array<{ heading?: string; body?: string }>;
    pitfalls?: string[];
    selfCheck?: string[];
  };
  try {
    parsed = JSON.parse(raw);
  } catch {
    logger.warn("buildStudyGuide: AI returned non-JSON", {
      courseId: opts.courseId,
      conceptId: concept.id,
    });
    return { ok: false, reason: "generation_failed" };
  }

  const payload: GuidePayload = {
    conceptId: concept.id,
    conceptName: concept.name,
    title: parsed.title?.trim() || `${concept.name} — Study Guide`,
    summary: parsed.summary?.trim() || "",
    sections: (parsed.sections ?? [])
      .map((s) => ({
        heading: (s.heading ?? "").trim(),
        body: (s.body ?? "").trim(),
      }))
      .filter((s) => s.heading && s.body),
    pitfalls: (parsed.pitfalls ?? [])
      .map((p) => (typeof p === "string" ? p.trim() : ""))
      .filter(Boolean),
    selfCheck: (parsed.selfCheck ?? [])
      .map((q) => (typeof q === "string" ? q.trim() : ""))
      .filter(Boolean),
    citations: chunkCitations,
  };

  return { ok: true, payload };
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1).trimEnd() + "…";
}
