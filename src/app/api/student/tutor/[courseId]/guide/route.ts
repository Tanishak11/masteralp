import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider } from "@/lib/ai/provider";
import { retrieveChunks, buildSourceContext } from "@/lib/services/retrieval";

/**
 * POST /api/student/tutor/[courseId]/guide
 *
 * Tutor-tab Guide mode generator. Returns a longer-form study guide
 * for a concept, structured for exam prep — definition, intuition,
 * deep-dive sections, common pitfalls, and a self-check.
 *
 * Body: { conceptId: string }
 * Returns: { conceptName, title, summary, sections[], pitfalls[], selfCheck[], citations[] }
 */

type GuidePayload = {
  conceptName: string;
  title: string;
  summary: string;
  sections: Array<{ heading: string; body: string }>;
  pitfalls: string[];
  selfCheck: string[];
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

  const materials = await db.material.findMany({
    where: { courseId, processingStatus: "READY", studentUse: true },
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
        userId: session.user.id,
        allowedUserIds: materials.map((m) => m.userId),
      });
      sourceContext = buildSourceContext(chunks, 5000);
      chunkCitations = chunks.slice(0, 6).map((c) => ({
        materialTitle: c.materialTitle,
        snippet: truncate(c.text, 220),
      }));
    } catch (err) {
      logger.warn("/tutor/guide: retrieval failed; proceeding ungrounded", {
        courseId,
        conceptId: concept.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const systemPrompt = `You write study guides for a university student preparing for an exam.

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

  const userPrompt =
    `Concept: ${concept.name}\n\n` +
    (sourceContext
      ? `SOURCE MATERIAL (cite from these when relevant):\n${sourceContext}\n\n`
      : "(No course material available — use textbook-standard treatment.)\n\n") +
    "Now produce the JSON.";

  const raw = await getAIProvider().generateText({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    maxTokens: 2400,
    temperature: 0.3,
    json: true,
  });

  if (!raw) {
    return NextResponse.json(
      { error: "Generation failed; try again." },
      { status: 502 },
    );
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
    logger.warn("/tutor/guide: AI returned non-JSON", {
      courseId,
      conceptId: concept.id,
    });
    return NextResponse.json(
      { error: "Generation failed; try again." },
      { status: 502 },
    );
  }

  const payload: GuidePayload = {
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

  return NextResponse.json(payload);
}

function truncate(s: string, n: number): string {
  if (s.length <= n) return s;
  return s.slice(0, n - 1).trimEnd() + "…";
}
