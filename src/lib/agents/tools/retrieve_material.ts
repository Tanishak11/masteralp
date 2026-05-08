import { z } from "zod/v4";
import { retrieveChunks } from "@/lib/services/retrieval";
import { findCourseMaterials } from "@/lib/services/study-plan";
import { defineTool } from "./registry";

/**
 * Pull the most relevant chunks from the course's uploaded materials for a
 * given query (and optional concept hint). The agent uses these as grounding
 * for its explanation — it should quote / cite from the returned snippets
 * rather than rely on parametric knowledge.
 *
 * Note: we run retrieval as `audience="student"` so professor-only materials
 * (e.g. answer keys) are filtered out before they reach the model.
 */
export const retrieveMaterialTool = defineTool(
  "retrieve_material",
  "Search the course's materials for chunks relevant to a query. Returns up to 6 grounded snippets with titles, sections, and page numbers for citation.",
  z.object({
    query: z.string().min(2).max(400),
    conceptHint: z.string().max(120).optional(),
    topK: z.number().int().min(1).max(8).optional(),
  }),
  async ({ query, conceptHint, topK = 6 }, ctx) => {
    if (!ctx.courseId) return { chunks: [] as const };

    const { studentMaterials, professorMaterials, professorIds } =
      await findCourseMaterials(ctx.studentId, ctx.courseId);
    const materialIds = [
      ...studentMaterials.map((m) => m.id),
      ...professorMaterials.map((m) => m.id),
    ];
    if (materialIds.length === 0) return { chunks: [] as const };

    const chunks = await retrieveChunks({
      materialIds,
      query,
      conceptHints: conceptHint ? [conceptHint] : undefined,
      topK,
      userId: ctx.studentId,
      allowedUserIds: [ctx.studentId, ...professorIds],
      includeUnmatched: false,
      audience: "student",
    });

    return {
      chunks: chunks.map((c) => ({
        id: c.id,
        materialTitle: c.materialTitle,
        sectionTitle: c.sectionTitle,
        pageNumber: c.pageNumber,
        text: c.text.length > 600 ? c.text.slice(0, 600) + "…" : c.text,
        matchedTopic: c.matchedTopic,
      })),
    };
  },
);
