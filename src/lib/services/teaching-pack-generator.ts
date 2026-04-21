// ───────────────────────────────────────────────────────────────────────────
//  teaching-pack-generator.ts
//
//  Builds a "Teaching Pack" — paired lecture notes (markdown) + slide deck
//  outline — for a professor, grounded in either a syllabus week or a
//  custom prompt (or both). A single LLM call returns both artifacts so
//  they share an outline and stay aligned.
//
//  Pure service: no DB writes here, no auth. The route handler persists
//  the result into `GeneratedContent`. Keeps this function easy to test
//  and reuse from a cron / batch flow later.
// ───────────────────────────────────────────────────────────────────────────

import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getGenerationAIProvider } from "@/lib/ai/provider";

export interface SlideSpec {
  title: string;
  bullets: string[];
  notes: string;
}

export interface TeachingPackContent {
  lectureNotes: { markdown: string };
  slideDeck: { slides: SlideSpec[] };
  syllabusWeekNumber: number | null;
  customPrompt: string | null;
  courseId: string;
  /// Human-readable summary the UI can show under the title.
  weekLabel: string | null;
  /// Echoed back so the title-slide / pack title can reference them.
  courseCode: string;
  courseTitle: string;
}

export interface TeachingPackInput {
  courseId: string;
  professorId: string;
  syllabusWeekNumber: number | null;
  customPrompt: string | null;
}

export interface TeachingPackResult {
  content: TeachingPackContent;
  /// Title we'll suggest to the route layer if the caller didn't pass one.
  suggestedTitle: string;
}

/// Cap material text so the prompt fits comfortably under any provider's
/// context window. ~6k tokens of context = ~24k chars (very rough). We
/// keep the cap low to leave room for the syllabus context + the JSON
/// response.
const MAX_MATERIAL_CHARS = 24_000;
const PER_MATERIAL_CHAR_CAP = 4_000;

const SYSTEM_PROMPT = `You are an expert instructional designer building a teaching pack for a college professor's class session. Your output is a tightly aligned slide deck + per-slide professor notes that the professor can deliver in a 50–75 minute session.

OUTPUT: VALID JSON ONLY. No prose outside the JSON. No code fences.

JSON shape:
{
  "lectureNotes": { "markdown": "..." },
  "slideDeck": {
    "slides": [
      { "title": "...", "bullets": ["..."], "notes": "..." }
    ]
  }
}

DESIGN THE SLIDES FIRST, THEN WRITE THE NOTES TO MATCH THEM. The slides ARE the structure of the lecture. Build them as the spine, then write a notes section that walks through each slide in order.

SLIDES (the spine — 12–18 slides total):
- Slide 1 = title slide. title = the lecture topic (5–8 words, NOT generic like "Course Introduction"). bullets = 1–3 lines: course code, week label, what this session covers. notes = a 2-sentence opener the professor can say aloud.
- Slides 2–N = one substantive idea per slide. STRUCTURE THE DECK as: setup (1–2 slides) → core content (8–12 slides covering each concept/derivation/example) → application/practice (1–2 slides) → wrap-up (1 slide).
- Each content slide:
  • title: short and SPECIFIC. NOT "Overview" or "Key Concepts". Use the actual concept ("Two-bit saturating counters", "Why MIPS uses delayed branches"). 3–7 words.
  • bullets: 3–6 substantive bullets, each 8–18 words. Bullets must teach, not just list nouns. Bad: "Branch prediction". Good: "Branch prediction guesses target before resolution to avoid 2-cycle stall."
  • Use sub-bullets via "  •" indent inside the bullet string when one idea has nested points.
  • notes: a 3–5 sentence script the professor can read aloud. Include the exact thing to SAY, an example to work, and a transition sentence to the next slide.
- Avoid slides whose only content is "Welcome", "Logistics", or "Q&A". Logistics is one bullet on the title slide. Q&A is implicit.
- DO include slides for: a worked example with concrete numbers; an "anticipated misconception" callout; a "test your understanding" think-pair-share question.

LECTURE NOTES (the long-form companion — 800–1500 words):
- Markdown. Structured AS A SLIDE-BY-SLIDE WALK-THROUGH so the notes literally map to the slides.
- Sections in order:
  1. \`## Session overview\` — 2–3 sentences: what the professor is teaching today and why it matters. ONE \`### Learning outcomes\` subsection listing 3–4 outcomes.
  2. \`## Pre-class checklist\` — bulleted list: materials to have open, board space needed, demo to set up.
  3. \`## Slide-by-slide script\` — one \`### Slide N — <slide title>\` subsection per content slide (skip the title slide). Each subsection: a paragraph of what to say, a "**Board work:**" or "**Demo:**" line if relevant, and a "**Watch for:**" callout flagging the common student misconception or question. Notes here EXPAND on the slide's \`notes\` field — they're for the professor to study before class, not read live.
  4. \`## Wrap-up & exit ticket\` — 2 sentences for the closing, and a short exit-ticket question that targets the session's learning outcome.
- Tight, declarative sentences. Avoid filler ("Begin with a warm welcome to students"). The professor knows how to be polite — give them substance.

GROUNDING (non-negotiable):
- Stay in the provided syllabus + materials context. Do NOT fabricate readings, theorems, formulas, names, or examples that aren't supported by the context.
- If the context is thin, lean on the listed learning outcomes and prerequisite concepts. Do not pad with generic content.
- If a "Professor's custom focus" is provided, it OVERRIDES default emphasis. Reshape the deck around it.`;

export async function generateTeachingPack(
  input: TeachingPackInput
): Promise<TeachingPackResult> {
  const { courseId, professorId, syllabusWeekNumber, customPrompt } = input;

  // 1. Course (always required — title slide needs it).
  const course = await db.course.findFirst({
    where: { id: courseId, professorId },
    select: { id: true, title: true, code: true },
  });
  if (!course) {
    throw new Error("Course not found or not owned by professor");
  }

  // 2. Optional syllabus week context.
  let weekContext = "";
  let weekLabel: string | null = null;
  let weekTitle: string | null = null;

  if (syllabusWeekNumber != null) {
    const syllabus = await db.syllabus.findUnique({
      where: { courseId },
      select: { id: true },
    });
    if (syllabus) {
      const week = await db.syllabusWeek.findUnique({
        where: {
          syllabusId_weekNumber: {
            syllabusId: syllabus.id,
            weekNumber: syllabusWeekNumber,
          },
        },
        include: {
          lessons: {
            orderBy: { lessonNumber: "asc" },
            include: {
              topics: { include: { topic: { select: { name: true } } } },
              concepts: { include: { concept: { select: { name: true } } } },
              materials: { select: { id: true, title: true, extractedText: true } },
            },
          },
          keyDates: true,
        },
      });

      if (week) {
        weekTitle = week.title;
        weekLabel = `Week ${week.weekNumber}${week.title ? `: ${week.title}` : ""}`;
        weekContext = formatWeekContext(week);
      }
    }
  }

  // 3. Material excerpts attached to this week's lessons.
  const materialContext = collectMaterialContext(weekContext);

  // 4. Build the user prompt.
  const userPrompt = buildUserPrompt({
    courseTitle: course.title,
    courseCode: course.code,
    weekLabel,
    weekContext,
    materialContext,
    customPrompt,
  });

  // 5. One LLM call returning both artifacts. Use the generation-tier
  //    provider (gpt-4.1 by default) so the deck has the depth and
  //    specificity the prompt asks for — gpt-4.1-mini collapses the
  //    bullets into platitudes.
  const { provider: ai, model } = getGenerationAIProvider();
  let raw: string | null = null;
  try {
    raw = await ai.generateText({
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userPrompt },
      ],
      maxTokens: 8000,
      temperature: 0.6,
      json: true,
    });
  } catch (err) {
    logger.error("teaching-pack: LLM call failed", {
      error: err instanceof Error ? err.message : String(err),
      courseId,
      syllabusWeekNumber,
      model,
    });
    throw new Error("Failed to generate teaching pack");
  }

  if (!raw) {
    throw new Error("AI provider returned empty response");
  }

  const parsed = parseAndValidate(raw);

  const suggestedTitle = weekLabel
    ? `${course.code} — ${weekLabel}`
    : `${course.code} — ${truncate(customPrompt ?? "Custom teaching pack", 60)}`;

  return {
    content: {
      lectureNotes: parsed.lectureNotes,
      slideDeck: parsed.slideDeck,
      syllabusWeekNumber,
      customPrompt: customPrompt?.trim() || null,
      courseId,
      weekLabel,
      courseCode: course.code,
      courseTitle: course.title,
    },
    suggestedTitle,
  };
}

// ── Helpers ────────────────────────────────────────────────────────────────

interface WeekShape {
  weekNumber: number;
  title: string | null;
  theme: string | null;
  metadata: unknown;
  lessons: {
    lessonNumber: number;
    title: string;
    summary: string | null;
    metadata: unknown;
    topics: { extractedName: string; topic: { name: string } | null }[];
    concepts: { extractedName: string; concept: { name: string } | null }[];
    materials: { id: string; title: string; extractedText: string | null }[];
  }[];
  keyDates: { type: string; title: string; date: Date }[];
}

function formatWeekContext(week: WeekShape): string {
  const parts: string[] = [];
  parts.push(`Week ${week.weekNumber}${week.title ? `: ${week.title}` : ""}`);
  if (week.theme) parts.push(`Theme: ${week.theme}`);

  const meta = (week.metadata ?? null) as {
    textbookChapters?: string[];
    estimatedStudentHours?: number;
  } | null;
  if (meta?.textbookChapters?.length) {
    parts.push(`Textbook chapters: ${meta.textbookChapters.join(", ")}`);
  }
  if (meta?.estimatedStudentHours) {
    parts.push(`Estimated student hours: ${meta.estimatedStudentHours}`);
  }

  if (week.lessons.length) {
    parts.push("\nLessons this week:");
    for (const l of week.lessons) {
      parts.push(`- Lesson ${l.lessonNumber}: ${l.title}`);
      if (l.summary) parts.push(`  Summary: ${l.summary}`);
      const lmeta = (l.metadata ?? null) as {
        readings?: { source: string; chapters?: string; pages?: string }[];
        learningOutcomes?: string[];
        prerequisiteConcepts?: string[];
      } | null;
      if (lmeta?.learningOutcomes?.length) {
        parts.push(
          `  Learning outcomes: ${lmeta.learningOutcomes.map((o) => `"${o}"`).join("; ")}`
        );
      }
      if (lmeta?.prerequisiteConcepts?.length) {
        parts.push(
          `  Prerequisites: ${lmeta.prerequisiteConcepts.join(", ")}`
        );
      }
      if (lmeta?.readings?.length) {
        const r = lmeta.readings
          .map(
            (x) =>
              `${x.source}${x.chapters ? ` ch. ${x.chapters}` : ""}${
                x.pages ? ` pp. ${x.pages}` : ""
              }`
          )
          .join("; ");
        parts.push(`  Readings: ${r}`);
      }
      const topicNames = l.topics.map((t) => t.topic?.name ?? t.extractedName);
      if (topicNames.length) parts.push(`  Topics: ${topicNames.join(", ")}`);
      const conceptNames = l.concepts.map(
        (c) => c.concept?.name ?? c.extractedName
      );
      if (conceptNames.length) parts.push(`  Concepts: ${conceptNames.join(", ")}`);
    }
  }

  if (week.keyDates.length) {
    parts.push("\nKey dates this week:");
    for (const k of week.keyDates) {
      parts.push(
        `- ${k.type}: ${k.title} (${k.date.toISOString().slice(0, 10)})`
      );
    }
  }

  // Embed serialized materials at the end of the same string for the
  // collector; the collector splits them out before the cap is applied.
  const materials = week.lessons.flatMap((l) => l.materials);
  if (materials.length) {
    parts.push("\n---MATERIALS---");
    for (const m of materials) {
      if (!m.extractedText) continue;
      parts.push(`\n[Material: ${m.title}]\n${m.extractedText}`);
    }
  }

  return parts.join("\n");
}

function collectMaterialContext(combined: string): string {
  const idx = combined.indexOf("\n---MATERIALS---");
  if (idx === -1) return "";
  const materialsBlock = combined.slice(idx + "\n---MATERIALS---".length);
  // Truncate each per-material chunk, then truncate overall.
  const chunks = materialsBlock.split(/\n\[Material: /).filter((c) => c.trim());
  const truncated = chunks
    .map((c) => "[Material: " + truncate(c, PER_MATERIAL_CHAR_CAP))
    .join("\n");
  return truncate(truncated, MAX_MATERIAL_CHARS);
}

interface PromptInputs {
  courseTitle: string;
  courseCode: string;
  weekLabel: string | null;
  weekContext: string;
  materialContext: string;
  customPrompt: string | null;
}

function buildUserPrompt(p: PromptInputs): string {
  const sections: string[] = [];
  sections.push(
    `Course: ${p.courseCode} — ${p.courseTitle}` +
      (p.weekLabel ? `\nWeek: ${p.weekLabel}` : "")
  );

  if (p.weekContext) {
    // Strip the materials block out of the week context — we'll re-add
    // a truncated version under its own header.
    const weekOnly = p.weekContext.split("\n---MATERIALS---")[0];
    sections.push("\n=== Syllabus context ===\n" + weekOnly);
  } else {
    sections.push(
      "\n=== Syllabus context ===\n(No syllabus week selected — use the custom prompt below as the primary brief.)"
    );
  }

  if (p.materialContext) {
    sections.push(
      "\n=== Course material excerpts ===\n" +
        p.materialContext +
        "\n(Excerpts may be truncated. Lean on what's present; do not invent material that isn't here.)"
    );
  }

  if (p.customPrompt && p.customPrompt.trim()) {
    sections.push(
      "\n=== Professor's custom focus (HIGHEST PRIORITY) ===\n" +
        p.customPrompt.trim()
    );
  }

  sections.push(
    "\n=== Your task ===\nProduce the JSON object specified in the system prompt. Begin with `{`."
  );

  return sections.join("\n");
}

interface ParsedResponse {
  lectureNotes: { markdown: string };
  slideDeck: { slides: SlideSpec[] };
}

function parseAndValidate(raw: string): ParsedResponse {
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    // Some providers wrap JSON in a code fence — strip and retry.
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenced) {
      try {
        obj = JSON.parse(fenced[1]);
      } catch {
        throw new Error("AI returned non-JSON response");
      }
    } else {
      throw new Error("AI returned non-JSON response");
    }
  }

  if (!obj || typeof obj !== "object") {
    throw new Error("AI response is not an object");
  }
  const o = obj as Record<string, unknown>;
  const notes = o.lectureNotes as { markdown?: unknown } | undefined;
  const deck = o.slideDeck as { slides?: unknown } | undefined;

  if (!notes || typeof notes.markdown !== "string" || !notes.markdown.trim()) {
    throw new Error("AI response missing lectureNotes.markdown");
  }
  if (!deck || !Array.isArray(deck.slides) || deck.slides.length === 0) {
    throw new Error("AI response missing slideDeck.slides");
  }

  const slides: SlideSpec[] = deck.slides.map((raw, i) => {
    const s = raw as Record<string, unknown>;
    const title = typeof s.title === "string" ? s.title : `Slide ${i + 1}`;
    const bullets = Array.isArray(s.bullets)
      ? s.bullets.filter((b): b is string => typeof b === "string")
      : [];
    const notes = typeof s.notes === "string" ? s.notes : "";
    return { title, bullets, notes };
  });

  return {
    lectureNotes: { markdown: notes.markdown },
    slideDeck: { slides },
  };
}

function truncate(s: string, cap: number): string {
  if (s.length <= cap) return s;
  return s.slice(0, cap) + "\n…[truncated]";
}
