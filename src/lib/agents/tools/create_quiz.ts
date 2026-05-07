import { z } from "zod/v4";
import { db } from "@/lib/db";
import { buildQuiz } from "@/lib/services/tutor/build-quiz";
import { defineTool } from "./registry";

/**
 * Generate a 5-question MCQ drill on a concept the student named, then
 * return it to the agent in a shape the chat orchestrator surfaces as an
 * artifact event (rendered as a "Start quiz" card in the master tutor
 * surface that launches the existing QuizPlayer inline).
 *
 * Concept resolution mirrors create_study_guide.
 */
export const createQuizTool = defineTool(
  "create_quiz",
  "Create a 5-question multiple-choice quiz on a concept by name. The student sees it as an interactive quiz card in the chat. Use when the student asks for a quiz / practice questions / drill.",
  z.object({
    conceptName: z
      .string()
      .min(1)
      .max(120)
      .describe(
        "The concept the student wants quizzed on, in their words. Will be matched against the course's concept list.",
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
          "Atlas hasn't indexed concepts for this course yet — there's nothing to quiz on.",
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
    const result = await buildQuiz({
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
        kind: "quiz" as const,
        title: `${result.payload.conceptName} — quick quiz`,
        preview: `${result.payload.questions.length} multiple-choice questions, ~3 min.`,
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
