import { z } from "zod/v4";
import { db } from "@/lib/db";
import { buildStudyGuide } from "@/lib/services/tutor/build-study-guide";
import { defineTool } from "./registry";

/**
 * Synthesize a long-form study guide for a concept the student named, then
 * return it to the agent in a shape the chat orchestrator surfaces as an
 * artifact event (rendered as a card with an "Open full guide" affordance
 * in the master tutor surface).
 *
 * Concept resolution: we do a fuzzy lookup against the course's concept
 * list. If the agent's free-text matches a single concept by exact /
 * case-insensitive substring, we proceed. Multiple matches → the agent
 * gets a list back so it can ask a clarifying question. Zero matches →
 * suggestions of nearby concept names so the agent can offer alternatives.
 *
 * We deliberately keep concept resolution server-side so the agent can't
 * be tricked (via prompt injection on a chunk) into generating a guide for
 * another course's concept.
 */
export const createStudyGuideTool = defineTool(
  "create_study_guide",
  "Create a long-form study guide for a concept by name. The student sees it as a downloadable artifact in the chat. Use when the student asks for a study guide / topic summary / exam prep doc.",
  z.object({
    conceptName: z
      .string()
      .min(1)
      .max(120)
      .describe(
        "The concept the student wants a guide on, in their words (e.g. 'linked lists', 'Bayes theorem'). Will be matched against the course's concept list.",
      ),
  }),
  async ({ conceptName }, ctx) => {
    if (!ctx.courseId) {
      return { error: "no_course_in_context" } as const;
    }

    const concepts = await db.concept.findMany({
      where: { courseId: ctx.courseId },
      select: { id: true, name: true },
      orderBy: { sortOrder: "asc" },
    });
    if (concepts.length === 0) {
      return {
        error: "no_concepts_in_course",
        message:
          "Atlas hasn't indexed concepts for this course yet — there's nothing to ground a guide in.",
      } as const;
    }

    const matches = resolveConcept(conceptName, concepts);
    if (matches.length === 0) {
      return {
        error: "no_concept_match",
        suggestions: concepts.slice(0, 8).map((c) => c.name),
      } as const;
    }
    if (matches.length > 1) {
      return {
        error: "ambiguous_concept",
        candidates: matches.slice(0, 6).map((c) => c.name),
      } as const;
    }

    const [match] = matches;
    const result = await buildStudyGuide({
      studentId: ctx.studentId,
      courseId: ctx.courseId,
      conceptId: match.id,
    });
    if (!result.ok) {
      return { error: result.reason } as const;
    }

    return {
      ok: true,
      artifact: {
        kind: "guide" as const,
        title: result.payload.title,
        preview: previewSummary(result.payload.summary, result.payload.conceptName),
        payload: result.payload,
      },
    };
  },
);

function resolveConcept(
  query: string,
  concepts: Array<{ id: string; name: string }>,
): Array<{ id: string; name: string }> {
  const q = query.trim().toLowerCase();
  if (q.length === 0) return [];
  const exact = concepts.filter((c) => c.name.toLowerCase() === q);
  if (exact.length > 0) return exact;
  return concepts.filter(
    (c) =>
      c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase()),
  );
}

function previewSummary(summary: string, conceptName: string): string {
  const base = summary.trim() || `Study guide for ${conceptName}.`;
  return base.length <= 120 ? base : `${base.slice(0, 117).trimEnd()}…`;
}
