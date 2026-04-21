import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getAIProvider } from "@/lib/ai/provider";
import { retrieveChunks, buildSourceContext } from "@/lib/services/retrieval";

// ── AI-generated worked example for a concept ─────────────────────────
//
// One cached example per (concept, student). Shape:
//   { problem, steps: [{ hint, reveal }], finalAnswer, whyItWorks }
//
// The UI renders:
//   - Problem statement at the top
//   - Each step has a "Hint" (quick nudge) and "Reveal" (full working)
//     revealed on click
//   - Final answer shown at the end
//   - "Why this works" explains the underlying principle

export interface WorkedStep {
  hint: string;
  reveal: string;
}

export interface WorkedExampleContent {
  problem: string;
  steps: WorkedStep[];
  finalAnswer: string | null;
  whyItWorks: string | null;
}

interface WorkedExampleResult extends WorkedExampleContent {
  id: string;
  conceptId: string;
  createdAt: string;
  cached: boolean;
}

export async function getOrCreateWorkedExample(
  studentId: string,
  conceptId: string,
  force = false,
): Promise<WorkedExampleResult> {
  if (!force) {
    const existing = await db.workedExample.findUnique({
      where: { conceptId_studentId: { conceptId, studentId } },
    });
    if (existing) {
      return {
        id: existing.id,
        conceptId: existing.conceptId,
        problem: existing.problem,
        steps: (existing.steps as unknown as WorkedStep[]) ?? [],
        finalAnswer: existing.finalAnswer,
        whyItWorks: existing.whyItWorks,
        createdAt: existing.createdAt.toISOString(),
        cached: true,
      };
    }
  }

  const concept = await db.concept.findUnique({
    where: { id: conceptId },
    include: { course: { select: { id: true } } },
  });
  if (!concept) {
    throw new Error(`Concept ${conceptId} not found`);
  }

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
      topK: 6,
      userId: studentId,
      allowedUserIds: materials.map((m) => m.userId),
      preferLabels: ["example", "formula", "definition"],
    });
    sourceContext = buildSourceContext(chunks, 3500);
  }

  const content = await callAi(concept.name, sourceContext);

  const saved = await db.workedExample.upsert({
    where: { conceptId_studentId: { conceptId, studentId } },
    create: {
      conceptId,
      studentId,
      problem: content.problem,
      steps: content.steps as unknown as object,
      finalAnswer: content.finalAnswer,
      whyItWorks: content.whyItWorks,
    },
    update: {
      problem: content.problem,
      steps: content.steps as unknown as object,
      finalAnswer: content.finalAnswer,
      whyItWorks: content.whyItWorks,
      createdAt: new Date(),
    },
  });

  return {
    id: saved.id,
    conceptId,
    problem: saved.problem,
    steps: (saved.steps as unknown as WorkedStep[]) ?? [],
    finalAnswer: saved.finalAnswer,
    whyItWorks: saved.whyItWorks,
    createdAt: saved.createdAt.toISOString(),
    cached: false,
  };
}

async function callAi(
  conceptName: string,
  sourceContext: string,
): Promise<WorkedExampleContent> {
  const raw = await getAIProvider().generateText({
    messages: [
      {
        role: "system",
        content: `You write worked-example problems for a university tutor.

RULES:
1. The problem must be solvable with only what a student learning "${conceptName}" would know.
2. Between 3 and 6 steps. Each step has a short "hint" (1 sentence, nudging toward the next move) AND a longer "reveal" (2–3 sentences showing the actual work).
3. If formulas are involved, state them clearly.
4. End with a one-line final answer and a "why it works" explanation (1–2 sentences) that names the underlying principle.
5. If source materials are provided, stay consistent with the notation and style used there.
6. Return strict JSON — no markdown fences.

OUTPUT FORMAT:
{
  "problem": "...",
  "steps": [ { "hint": "...", "reveal": "..." } ],
  "finalAnswer": "...",
  "whyItWorks": "..."
}`,
      },
      {
        role: "user",
        content: [
          `CONCEPT: ${conceptName}`,
          "",
          sourceContext
            ? `SOURCE MATERIALS:\n${sourceContext}`
            : `No source materials available — design a clean, canonical problem for ${conceptName}.`,
        ].join("\n"),
      },
    ],
    maxTokens: 1500,
    temperature: 0.5,
    json: true,
  });

  if (!raw) return emptyFallback(conceptName);

  try {
    const first = raw.indexOf("{");
    const last = raw.lastIndexOf("}");
    if (first < 0 || last <= first) return emptyFallback(conceptName);
    const parsed = JSON.parse(raw.slice(first, last + 1)) as {
      problem?: string;
      steps?: WorkedStep[];
      finalAnswer?: string;
      whyItWorks?: string;
    };
    const steps = Array.isArray(parsed.steps)
      ? parsed.steps
          .filter(
            (s): s is WorkedStep =>
              !!s &&
              typeof (s as WorkedStep).hint === "string" &&
              typeof (s as WorkedStep).reveal === "string",
          )
          .slice(0, 6)
      : [];
    return {
      problem: parsed.problem?.trim() || `Practice problem on ${conceptName}`,
      steps: steps.length > 0 ? steps : emptyFallback(conceptName).steps,
      finalAnswer: parsed.finalAnswer ?? null,
      whyItWorks: parsed.whyItWorks ?? null,
    };
  } catch (err) {
    logger.warn("Worked example: JSON parse failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return emptyFallback(conceptName);
  }
}

function emptyFallback(conceptName: string): WorkedExampleContent {
  return {
    problem: `Try a problem involving ${conceptName}.`,
    steps: [
      {
        hint: "We couldn't generate a worked example automatically.",
        reveal:
          "Ask the AI tutor to explain this concept step by step, or try the flashcards tab to check your understanding.",
      },
    ],
    finalAnswer: null,
    whyItWorks: null,
  };
}
