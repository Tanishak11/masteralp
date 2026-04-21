import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider } from "@/lib/ai/provider";
import { retrieveChunks, buildSourceContext } from "@/lib/services/retrieval";

/**
 * AI-generated flashcards for a single concept.
 *
 * Mirrors the grounding approach from micro-lessons.ts: we pull the top
 * material chunks for the concept name, pass them to the AI as source
 * context, and ask for N Anki-style front/back pairs. All generated cards
 * get `source: AI_GENERATED` so we can tell them apart from future
 * professor-authored ones.
 *
 * Idempotency: if the concept already has ≥ `count` cards, we no-op.
 * The student-facing "Generate more" button bypasses this (pass force=true).
 */

export interface GeneratorOptions {
  /** Concept to generate cards for. The concept's course drives material retrieval. */
  conceptId: string;
  /** Student requesting generation — used only for retrieval audit. Use any
   *  valid user ID (the course professor is a safe default when the generator
   *  runs from a seed script with no particular student in context). */
  studentId: string;
  /** Target card count for this concept (default 5). */
  count?: number;
  /** If true, skip the idempotency check and always generate `count` more. */
  force?: boolean;
}

export interface GeneratedPair {
  front: string;
  back: string;
}

/** Create flashcards for a concept and return what was written. */
export async function generateFlashcardsForConcept(
  opts: GeneratorOptions,
): Promise<{ created: number; cards: GeneratedPair[] }> {
  const count = opts.count ?? 5;

  const concept = await db.concept.findUnique({
    where: { id: opts.conceptId },
    include: {
      course: { select: { id: true, professorId: true } },
      _count: { select: { flashcards: true } },
    },
  });
  if (!concept) {
    throw new Error(`Concept ${opts.conceptId} not found`);
  }

  // Idempotency — don't spam the DB if the deck is already filled.
  if (!opts.force && concept._count.flashcards >= count) {
    return { created: 0, cards: [] };
  }

  // Retrieve grounded material chunks for this concept.
  const materials = await db.material.findMany({
    where: { courseId: concept.courseId, processingStatus: "READY" },
    select: { id: true, userId: true },
    take: 20,
  });

  let sourceContext = "";
  if (materials.length > 0) {
    const chunks = await retrieveChunks({
      materialIds: materials.map((m) => m.id),
      query: concept.name,
      conceptHints: [concept.name],
      topK: 8,
      userId: opts.studentId,
      allowedUserIds: materials.map((m) => m.userId),
      preferLabels: ["definition", "example", "formula"],
    });
    sourceContext = buildSourceContext(chunks, 3500);
  }

  const pairs = await callAi(concept.name, sourceContext, count);

  if (pairs.length === 0) {
    logger.warn("Flashcard generation returned 0 cards", {
      conceptId: concept.id,
      sourceChunks: sourceContext.length,
    });
    return { created: 0, cards: [] };
  }

  // Persist, skipping any duplicates (front+back) of existing cards.
  const existing = await db.flashcard.findMany({
    where: { conceptId: concept.id },
    select: { front: true, back: true },
  });
  const seen = new Set(existing.map((c) => `${c.front}|||${c.back}`));

  const toCreate = pairs.filter(
    (p) => !seen.has(`${p.front}|||${p.back}`),
  );

  if (toCreate.length === 0) {
    return { created: 0, cards: [] };
  }

  await db.flashcard.createMany({
    data: toCreate.map((p) => ({
      courseId: concept.courseId,
      conceptId: concept.id,
      front: p.front,
      back: p.back,
      source: "AI_GENERATED" as const,
    })),
  });

  logger.info("Generated flashcards", {
    conceptId: concept.id,
    requested: count,
    created: toCreate.length,
  });

  return { created: toCreate.length, cards: toCreate };
}

// ── AI call ─────────────────────────────────────────────────────────────

async function callAi(
  conceptName: string,
  sourceContext: string,
  count: number,
): Promise<GeneratedPair[]> {
  const ai = getAIProvider();
  const raw = await ai.generateText({
    messages: [
      {
        role: "system",
        content: `You generate Anki-style flashcards for a university course. Each card is a single crisp question (front) with a focused answer (back).

RULES:
1. Exactly ${count} cards.
2. Each front is a SPECIFIC question — no generic "Explain X" prompts.
3. Each back is 1–3 sentences, concrete, and stands alone.
4. If source materials are provided, cards MUST be factually grounded in them. Don't invent.
5. Vary card types: definitions, examples, distinguishing pairs ("A vs. B"), "what happens if…", "why does X…".
6. No card duplicates another card's question.
7. No meta chatter ("Here are the cards" etc.). Return JSON only.

OUTPUT FORMAT (strict JSON, no markdown):
{
  "cards": [
    { "front": "...", "back": "..." }
  ]
}`,
      },
      {
        role: "user",
        content: [
          `CONCEPT: ${conceptName}`,
          "",
          sourceContext
            ? `SOURCE MATERIALS:\n${sourceContext}`
            : `No source materials available — use careful, well-known academic knowledge about ${conceptName}. Do not invent sources.`,
        ].join("\n"),
      },
    ],
    maxTokens: 1500,
    temperature: 0.4,
    json: true,
  });

  if (!raw) return [];

  try {
    // Tolerate stray markdown fencing.
    const first = raw.indexOf("{");
    const last = raw.lastIndexOf("}");
    if (first < 0 || last <= first) return [];
    const json = raw.slice(first, last + 1);
    const parsed = JSON.parse(json) as { cards?: GeneratedPair[] };
    const cards = Array.isArray(parsed.cards) ? parsed.cards : [];
    return cards
      .filter(
        (c): c is GeneratedPair =>
          typeof c?.front === "string" &&
          typeof c?.back === "string" &&
          c.front.trim().length > 0 &&
          c.back.trim().length > 0,
      )
      .slice(0, count);
  } catch (err) {
    logger.warn("Flashcard generator: JSON parse failed", {
      error: err instanceof Error ? err.message : String(err),
      rawPreview: raw.slice(0, 200),
    });
    return [];
  }
}
