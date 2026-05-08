import { z } from "zod/v4";
import { db } from "@/lib/db";
import { defineTool } from "./registry";
import {
  analyzeStudentWork,
  type VisionDiagnosis,
} from "@/lib/services/vision-grading";

/**
 * Phase 11 — Vision Tutor tool.
 *
 * Pulls a stored WorkAnalysis row by id (the upload + analysis happens
 * in `/api/mastery-path/work-analysis/route.ts` so the agent never
 * touches raw images). On a fresh analysis request without a stored
 * row, the tool calls `analyzeStudentWork` directly — used by the
 * Director when stitching a vision turn into a session.
 */
export const analyzeStudentWorkTool = defineTool(
  "analyze_student_work",
  "Read a stored WorkAnalysis (line-by-line diagnosis of a photographed piece of student work) by id. The upload route owns the actual analysis; this tool just surfaces the result to the agent so it can reason about which concept to drill next.",
  z.object({
    workAnalysisId: z.string(),
  }),
  async (args, ctx) => {
    const row = await db.workAnalysis.findUnique({
      where: { id: args.workAnalysisId },
      select: {
        id: true,
        studentId: true,
        courseId: true,
        mode: true,
        output: true,
        taskDescription: true,
        conceptHintId: true,
        createdAt: true,
      },
    });
    if (!row) {
      return { error: "WorkAnalysis not found" } as const;
    }
    if (row.studentId !== ctx.studentId) {
      return { error: "Forbidden: another student's analysis" } as const;
    }
    if (ctx.courseId && row.courseId !== ctx.courseId) {
      return { error: "Course mismatch" } as const;
    }
    return {
      workAnalysisId: row.id,
      mode: row.mode,
      taskDescription: row.taskDescription,
      conceptHintId: row.conceptHintId,
      analyzedAt: row.createdAt.toISOString(),
      diagnosis: row.output as unknown as VisionDiagnosis,
    };
  },
);

// Re-export for any caller wanting to run a vision analysis programmatically
// without the route's request/upload plumbing.
export { analyzeStudentWork };
