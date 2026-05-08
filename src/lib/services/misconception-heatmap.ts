import { db } from "@/lib/db";

/**
 * Misconception heatmap service (audit 2026-05 follow-up).
 *
 * For a course, returns a (concept × student) grid where each cell
 * counts the student's *confident-wrong* responses on that concept.
 * The whole point of MasterAlp's wedge is exposing this grid — a
 * professor scanning it sees "everyone in row 4 is dark" and knows
 * Friday's lecture has to revisit row 4.
 *
 * Confident-wrong = isCorrect === false AND
 *   (confidence === HIGH OR confidence === VERY_HIGH).
 *
 * Sorting:
 *   - Concept rows: by total confident-wrong count, descending.
 *   - Student columns: by total confident-wrong count, descending.
 *
 * The aggregation runs in a single grouped SELECT plus one extra fan-
 * out for question→concept resolution. For typical class sizes
 * (≤ 200 students × ≤ 50 concepts) this is well under 100ms.
 */

import type { ConfidenceLevel, ErrorType } from "@/generated/prisma/client";

const CONFIDENT: ConfidenceLevel[] = ["HIGH", "VERY_HIGH"];

export interface HeatmapStudent {
  id: string;
  /** Initials only — the heatmap UI never shows raw names. */
  initials: string;
  totalConfidentWrong: number;
}

export interface HeatmapConcept {
  id: string;
  title: string;
  totalConfidentWrong: number;
  /** How many *distinct* students are confidently wrong here. */
  studentsAffected: number;
}

export interface HeatmapCell {
  studentId: string;
  conceptId: string;
  /** Confident-wrong responses by this student on this concept. */
  confidentWrong: number;
  /** Top-1 errorType seen for this pairing — what to repair. */
  topErrorType: ErrorType | null;
}

export interface MisconceptionHeatmap {
  courseId: string;
  generatedAt: string;
  students: HeatmapStudent[];
  concepts: HeatmapConcept[];
  cells: HeatmapCell[];
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return "??";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export async function getMisconceptionHeatmap(
  courseId: string,
  options: { topConcepts?: number } = {},
): Promise<MisconceptionHeatmap> {
  const topConceptCap = Math.max(5, Math.min(50, options.topConcepts ?? 25));

  // 1. Pull every confident-wrong response in this course in one query.
  //    The join goes attempt_responses → attempt → assessment to filter
  //    by courseId, and pulls question→concept links inline.
  const rows = await db.attemptResponse.findMany({
    where: {
      isCorrect: false,
      confidence: { in: CONFIDENT },
      attempt: { assessment: { courseId } },
    },
    select: {
      attempt: { select: { studentId: true } },
      question: {
        select: {
          id: true,
          concepts: { select: { conceptId: true } },
        },
      },
      errorType: true,
    },
  });

  if (rows.length === 0) {
    return {
      courseId,
      generatedAt: new Date().toISOString(),
      students: [],
      concepts: [],
      cells: [],
    };
  }

  // 2. Resolve concept titles for the unique concept IDs we touched.
  const conceptIds = new Set<string>();
  for (const r of rows) {
    for (const link of r.question.concepts) conceptIds.add(link.conceptId);
  }
  const concepts = conceptIds.size
    ? await db.concept.findMany({
        where: { id: { in: Array.from(conceptIds) } },
        select: { id: true, name: true },
      })
    : [];
  // The Concept model uses `name` (not `title`) — the heatmap UI keeps
  // calling it "title" since that's the user-facing word for it.
  const conceptTitle = new Map(concepts.map((c) => [c.id, c.name]));

  // 3. Build (student × concept) cell counts and per-cell error-type
  //    histograms (so we can surface "top error type" without a second
  //    pass).
  type CellAcc = {
    confidentWrong: number;
    errorTypeCounts: Map<ErrorType, number>;
  };
  const cellMap = new Map<string, CellAcc>();
  const cellKey = (studentId: string, conceptId: string) =>
    `${studentId}::${conceptId}`;

  const studentTotals = new Map<string, number>();
  const conceptTotals = new Map<string, number>();
  const conceptStudents = new Map<string, Set<string>>();

  for (const r of rows) {
    const studentId = r.attempt.studentId;
    studentTotals.set(studentId, (studentTotals.get(studentId) ?? 0) + 1);
    for (const link of r.question.concepts) {
      const conceptId = link.conceptId;
      conceptTotals.set(conceptId, (conceptTotals.get(conceptId) ?? 0) + 1);
      let setForConcept = conceptStudents.get(conceptId);
      if (!setForConcept) {
        setForConcept = new Set<string>();
        conceptStudents.set(conceptId, setForConcept);
      }
      setForConcept.add(studentId);

      const key = cellKey(studentId, conceptId);
      let acc = cellMap.get(key);
      if (!acc) {
        acc = { confidentWrong: 0, errorTypeCounts: new Map() };
        cellMap.set(key, acc);
      }
      acc.confidentWrong += 1;
      if (r.errorType) {
        acc.errorTypeCounts.set(
          r.errorType,
          (acc.errorTypeCounts.get(r.errorType) ?? 0) + 1,
        );
      }
    }
  }

  // 4. Pick the top N concepts and pull only their cells. This keeps
  //    the wire payload manageable for very long-running courses with
  //    hundreds of concepts.
  const topConcepts = Array.from(conceptTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, topConceptCap)
    .map(([id, total]) => ({
      id,
      title: conceptTitle.get(id) ?? id,
      totalConfidentWrong: total,
      studentsAffected: conceptStudents.get(id)?.size ?? 0,
    }));
  const includedConceptIds = new Set(topConcepts.map((c) => c.id));

  // 5. Resolve student names for the students that have any cell in
  //    the included concepts. Only initials make it to the response.
  const includedStudents = new Set<string>();
  for (const r of rows) {
    if (
      r.question.concepts.some((link) =>
        includedConceptIds.has(link.conceptId),
      )
    ) {
      includedStudents.add(r.attempt.studentId);
    }
  }
  const studentRecords = includedStudents.size
    ? await db.user.findMany({
        where: { id: { in: Array.from(includedStudents) } },
        select: { id: true, name: true },
      })
    : [];
  const students: HeatmapStudent[] = studentRecords
    .map((u) => ({
      id: u.id,
      initials: initialsFromName(u.name),
      totalConfidentWrong: studentTotals.get(u.id) ?? 0,
    }))
    .sort((a, b) => b.totalConfidentWrong - a.totalConfidentWrong);

  // 6. Flatten cells into the wire shape.
  const cells: HeatmapCell[] = [];
  for (const conceptId of includedConceptIds) {
    for (const student of students) {
      const acc = cellMap.get(cellKey(student.id, conceptId));
      if (!acc || acc.confidentWrong === 0) continue;
      let topErrorType: ErrorType | null = null;
      let topCount = 0;
      for (const [type, count] of acc.errorTypeCounts) {
        if (count > topCount) {
          topErrorType = type;
          topCount = count;
        }
      }
      cells.push({
        studentId: student.id,
        conceptId,
        confidentWrong: acc.confidentWrong,
        topErrorType,
      });
    }
  }

  return {
    courseId,
    generatedAt: new Date().toISOString(),
    students,
    concepts: topConcepts,
    cells,
  };
}
