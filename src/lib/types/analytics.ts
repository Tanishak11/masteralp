export interface DiagnosticSignal {
  type: "HIGH_CONFIDENCE_INCORRECT" | "LOW_CONFIDENCE_CORRECT" | "RUSHED_INCORRECT";
  questionId: string;
  prompt?: string;
  timeSpent?: number;
}

export function parseDiagnosticSignals(json: unknown): DiagnosticSignal[] {
  if (!Array.isArray(json)) return [];
  return json as DiagnosticSignal[];
}

export interface ConfidenceDistribution {
  conceptId: string;
  conceptName: string;
  mastery: number;
  misconception: number;
  unstable: number;
  knowledgeGap: number;
  total: number;
}

export interface MisconceptionAlert {
  studentId: string;
  studentName: string;
  conceptId: string;
  conceptName: string;
  courseId: string;
  courseName: string;
  count: number;
  lastOccurredAt: Date;
}
