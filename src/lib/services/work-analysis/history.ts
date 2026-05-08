import { db } from "@/lib/db";

/**
 * UX Wave 3 — paginated WorkAnalysis history for the homework surface.
 *
 * Returns the student's most recent vision-tutor analyses in a course,
 * with the per-line summary extracted from `output` if present so the
 * history strip can preview each card without an extra parse.
 */

export type WorkAnalysisHistoryItem = {
  id: string;
  imageUrl: string;
  taskDescription: string | null;
  conceptHintId: string | null;
  conceptHintName: string | null;
  mode: "TUTOR" | "GRADE";
  createdAt: string;
  /** Number of lines the vision tutor analyzed. Falls back to 0. */
  lineCount: number;
  /** Number of lines flagged with a misconception / error. */
  errorLineCount: number;
};

export async function getWorkAnalysisHistory(args: {
  studentId: string;
  courseId: string;
  limit?: number;
}): Promise<WorkAnalysisHistoryItem[]> {
  const limit = Math.min(Math.max(args.limit ?? 12, 1), 50);
  let rows;
  try {
    rows = await db.workAnalysis.findMany({
      where: { studentId: args.studentId, courseId: args.courseId },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        imageUrl: true,
        taskDescription: true,
        conceptHintId: true,
        mode: true,
        output: true,
        createdAt: true,
        conceptHint: { select: { name: true } },
      },
    });
  } catch {
    return [];
  }
  return rows.map((r) => {
    const { lineCount, errorLineCount } = summarizeLines(r.output);
    return {
      id: r.id,
      imageUrl: r.imageUrl,
      taskDescription: r.taskDescription,
      conceptHintId: r.conceptHintId,
      conceptHintName: r.conceptHint?.name ?? null,
      mode: r.mode as "TUTOR" | "GRADE",
      createdAt: r.createdAt.toISOString(),
      lineCount,
      errorLineCount,
    };
  });
}

function summarizeLines(output: unknown): {
  lineCount: number;
  errorLineCount: number;
} {
  if (!output || typeof output !== "object") return { lineCount: 0, errorLineCount: 0 };
  const o = output as Record<string, unknown>;
  const lines = Array.isArray(o.lines) ? (o.lines as Array<Record<string, unknown>>) : [];
  let errorLineCount = 0;
  for (const line of lines) {
    const v =
      typeof line.verdict === "string"
        ? (line.verdict as string).toUpperCase()
        : "";
    if (v === "WRONG" || v === "ERROR" || v === "FAIL" || v === "MISCONCEPTION") {
      errorLineCount += 1;
    }
  }
  return { lineCount: lines.length, errorLineCount };
}
