import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider } from "@/lib/ai/provider";
import { retrieveChunks, buildSourceContext } from "@/lib/services/retrieval";

/**
 * POST /api/student/tutor/[courseId]/explain
 *
 * Tutor-tab Explain mode generator. Returns a structured explanation
 * of a concept, grounded in the course's uploaded materials.
 *
 * Body: { conceptId: string }
 * Returns: { conceptName, oneLine, whyItMatters, keyIdeas[], example, citations[] }
 */

type ExplanationPayload = {
  conceptName: string;
  oneLine: string;
  whyItMatters: string;
  keyIdeas: Array<{ heading: string; explanation: string }>;
  example: string;
  citations: Array<{ materialTitle: string; snippet: string }>;
};

export async function POST(
  request: Request,
  ctx: { params: Promise<{ courseId: string }> },
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { courseId } = await ctx.params;
  const body = (await request.json().catch(() => null)) as
    | { conceptId?: string }
    | null;
  if (!body?.conceptId) {
    return NextResponse.json(
      { error: "conceptId is required" },
      { status: 400 },
    );
  }

  const enrollment = await db.enrollment.findUnique({
    where: {
      courseId_studentId: { courseId, studentId: session.user.id },
    },
    select: { courseId: true },
  });
  if (!enrollment) {
    return NextResponse.json({ error: "Not enrolled" }, { status: 403 });
  }

  const concept = await db.concept.findUnique({
    where: { id: body.conceptId },
    select: { id: true, name: true, courseId: true },
  });
  if (!concept || concept.courseId !== courseId) {
    return NextResponse.json(
      { error: "Concept not found in course" },
      { status: 404 },
    );
  }

  // Retrieve grounded material chunks for the concept name. Same pattern
  // the flashcard generator uses.
  const materials = await db.material.findMany({
    where: { courseId, processingStatus: "READY", studentUse: true },
    select: { id: true, userId: true, title: true },
    take: 20,
  });

  let sourceContext = "";
  let chunkCitations: Array<{ materialTitle: string; snippet: string }> = [];
  if (materials.length > 0) {
    try {
      const chunks = await retrieveChunks({
        materialIds: materials.map((m) => m.id),
        query: concept.name,
        conceptHints: [concept.name],
        topK: 8,
        userId: session.user.id,
        allowedUserIds: materials.map((m) => m.userId),
        preferLabels: ["definition", "example", "formula"],
      });
      sourceContext = buildSourceContext(chunks, 3500);
      chunkCitations = chunks.slice(0, 4).map((c) => ({
        materialTitle: c.materialTitle,
        snippet: truncate(c.text, 220),
      }));
    } catch (err) {
      logger.warn("/tutor/explain: retrieval failed; proceeding ungrounded", {
        courseId,
        conceptId: concept.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const systemPrompt = `You explain a single course concept clearly to a university student.

Output ONLY valid JSON matching this exact shape:
{
  "oneLine": string,
  "whyItMatters": string,
  "keyIdeas": [{ "heading": string, "explanation": string }],
  "example": string
}

Constraints:
- "oneLine": 1 sentence, plain English, the student-facing definition.
- "whyItMatters": 2–3 sentences about when this comes up and why it's worth understanding.
- "keyIdeas": 2–4 entries. Each "heading" is 2–6 words; each "explanation" is 2–4 sentences.
- "example": one concrete worked example, 2–4 sentences.
- Stay grounded in the SOURCE MATERIAL when it's provided. If material is silent, lean on widely-known textbook treatment.
- No markdown, no code fences, no commentary. JSON only.`;

  const userPrompt =
    `Concept: ${concept.name}\n\n` +
    (sourceContext
      ? `SOURCE MATERIAL (cite from these when possible):\n${sourceContext}\n\n`
      : "(No course material available — use textbook-standard treatment.)\n\n") +
    "Now produce the JSON.";

  const raw = await getAIProvider().generateText({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    maxTokens: 1400,
    temperature: 0.4,
    json: true,
  });

  if (!raw) {
    return NextResponse.json(
      { error: "Generation failed; try again." },
      { status: 502 },
    );
  }

  let parsed: {
    oneLine?: string;
    whyItMatters?: string;
    keyIdeas?: Array<{ heading?: string; explanation?: string }>;
    example?: string;
  };
  try {
    parsed = JSON.parse(raw);
  } catch {
    logger.warn("/tutor/explain: AI returned non-JSON; trying to recover", {
      courseId,
      conceptId: concept.id,
    });
    return NextResponse.json(
      { error: "Generation failed; try again." },
      { status: 502 },
    );
  }

  const payload: ExplanationPayload = {
    conceptName: concept.name,
    oneLine: parsed.oneLine?.trim() || `${concept.name} — definition coming soon.`,
    whyItMatters: parsed.whyItMatters?.trim() || "",
    keyIdeas: (parsed.keyIdeas ?? [])
      .map((k) => ({
        heading: (k.heading ?? "").trim(),
        explanation: (k.explanation ?? "").trim(),
      }))
      .filter((k) => k.heading && k.explanation),
    example: parsed.example?.trim() || "",
    citations: chunkCitations,
  };

  return NextResponse.json(payload);
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1).trimEnd() + "…";
}
