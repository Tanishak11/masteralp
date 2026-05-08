import { z } from "zod/v4";
import { db } from "@/lib/db";
import type { UniversalSkillStateView } from "@/lib/types/universal-skill";
import { defineTool } from "./registry";

/**
 * Phase 15 — surface the cross-course mastery rollup to council agents.
 *
 * Returns the student's per-(UniversalConcept) pKnown, sorted strongest
 * first. Used by the Strategist to know which prerequisites the student
 * already mastered in OTHER courses (so it can skip warm-up or
 * recommend skipping ahead) and by the Director's downstream cascades
 * for the same purpose.
 *
 * `studentId` is taken from the auth context — the model never picks
 * which student to look up. This is the same defense-in-depth pattern
 * `get_knowledge_state` uses against prompt injection.
 *
 * Note: when no UniversalKnowledgeState rows exist for the student
 * (e.g. brand-new account, no rollups yet, or no auto-linked Concepts
 * in any of their courses), returns an empty array — not an error. The
 * agent should treat empty as "no cross-course evidence available".
 */
export const getUniversalSkillStateTool = defineTool(
  "get_universal_skill_state",
  "Return the student's cross-course mastery rollup as a list of UniversalConcepts they have mastered (or partially mastered) in any course. Use to decide which prerequisites to skip warm-up on, or to identify transferable mastery. Each entry includes pKnown, recencyDays, and per-source evidence.",
  z.object({
    /** Filter to entries with pKnown >= this floor. Default 0. */
    minPKnown: z.number().min(0).max(1).optional(),
    /** Cap on result count. Default 50. */
    limit: z.number().int().min(1).max(100).optional(),
  }),
  async (args, ctx) => {
    const minPKnown = args.minPKnown ?? 0;
    const limit = args.limit ?? 50;

    const rows = await db.universalKnowledgeState.findMany({
      where: {
        studentId: ctx.studentId,
        pKnown: { gte: minPKnown },
      },
      orderBy: [{ pKnown: "desc" }, { recencyDays: "asc" }],
      take: limit,
      select: {
        pKnown: true,
        recencyDays: true,
        evidence: true,
        universalConcept: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    if (rows.length === 0) {
      return {
        states: [],
        message:
          "No cross-course mastery evidence available yet for this student. Treat as 'no prior signal' and seed warm-up at default difficulty.",
      } as const;
    }

    // Resolve concept names for the evidence breakdown — the rollup
    // stores conceptIds + courseIds, but the agent benefits from
    // human-readable names for downstream reasoning.
    const evidenceConceptIds = new Set<string>();
    for (const r of rows) {
      const ev = (r.evidence as Array<{ conceptId?: string }> | null) ?? [];
      for (const e of ev) {
        if (e.conceptId) evidenceConceptIds.add(e.conceptId);
      }
    }
    const concepts =
      evidenceConceptIds.size > 0
        ? await db.concept.findMany({
            where: { id: { in: Array.from(evidenceConceptIds) } },
            select: { id: true, name: true },
          })
        : [];
    const nameById = new Map(concepts.map((c) => [c.id, c.name]));

    const states: UniversalSkillStateView[] = rows.map((r) => {
      const evidence = (
        (r.evidence as Array<{
          conceptId: string;
          courseId: string;
          pKnown: number;
          weight: number;
        }> | null) ?? []
      ).map((e) => ({
        courseId: e.courseId,
        conceptId: e.conceptId,
        conceptName: nameById.get(e.conceptId) ?? "Untitled concept",
        pKnown: round(e.pKnown),
        weight: round(e.weight),
      }));
      return {
        universalConceptId: r.universalConcept.id,
        universalConceptName: r.universalConcept.name,
        universalConceptSlug: r.universalConcept.slug,
        pKnown: round(r.pKnown),
        recencyDays: r.recencyDays,
        evidence,
      };
    });

    return { states };
  },
);

function round(x: number): number {
  return Math.round(x * 1000) / 1000;
}
