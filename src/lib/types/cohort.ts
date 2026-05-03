/**
 * Phase 13 — Class Brain payload types.
 *
 * `CohortSnapshotPayload` is what `cohort_snapshots.payload` (Json
 * column) carries. Frontend components read this shape directly; the
 * `cohort-intelligence.ts` orchestrator writes it.
 *
 * Keep this module client-safe: no `prisma`, `node:`, or server-only
 * imports.
 */

// ─── Misconception clusters (heatmap) ────────────────────────────────────

export type MisconceptionTrend = "rising" | "flat" | "falling";
export type ClusterSourceMix = {
  /// Share of cluster members from AgentMemory MISCONCEPTION embeddings.
  fromMemory: number;
  /// Share from AttemptResponse.errorType frequency rollup.
  fromErrorType: number;
};

export interface MisconceptionCluster {
  id: string; // stable hash of centroid
  label: string; // class-strategist named the cluster
  /// Anonymized student IDs (`ID-3F2A`) — populated for drill-in.
  anonStudentIds: string[];
  /// Sample of underlying AgentMemory ids (3 max) for evidence sheet.
  sampleMemoryIds: string[];
  /// The single concept the cluster maps to most often, if any.
  centroidConceptId: string | null;
  centroidConceptName: string | null;
  sourceMix: ClusterSourceMix;
  sharePct: number; // % of the cohort
  trend7d: MisconceptionTrend;
}

// ─── Predicted exam score distribution ───────────────────────────────────

export interface PredictedScoreBin {
  /// Inclusive lower percentage [0..100].
  lower: number;
  /// Exclusive upper percentage. Last bin uses 100.000001 internally.
  upper: number;
  count: number;
}

export interface PredictedScoreDistribution {
  assessmentId: string;
  assessmentTitle: string;
  dueDate: string; // ISO
  bins: PredictedScoreBin[]; // 10 bins, 0–10/10–20/...
  cohortMean: number; // 0..1
  cohortStdev: number; // 0..1
  /// Difference from the snapshot 7 days ago, null on day 1.
  sevenDayDeltaMean: number | null;
}

// ─── Concepts at risk ────────────────────────────────────────────────────

export type ConceptRiskSeverity = "high" | "medium" | "low";

export interface ConceptAtRisk {
  conceptId: string;
  conceptName: string;
  /// Cohort-wide average BKT pKnown (0..1).
  avgPKnown: number;
  /// % of students with pKnown < 0.6.
  pctBelowProficient: number;
  nextExamId: string | null;
  nextExamTitle: string | null;
  daysUntilExam: number | null;
  severity: ConceptRiskSeverity;
}

// ─── Suggested interventions ─────────────────────────────────────────────

export type InterventionWeekDay = "MON" | "TUE" | "WED" | "THU" | "FRI";

export interface SuggestedIntervention {
  id: string;
  headline: string; // "Pause 4 min Tuesday on chain rule"
  rationale: string;
  targetConceptIds: string[];
  estimatedMinutes: number; // 2..20
  /// Worked-example snippets pulled from materials. Up to 3.
  workedExampleSnippets: string[];
  weekDay: InterventionWeekDay;
}

// ─── At-risk students (anonymized) ───────────────────────────────────────

export type AtRiskKind = "trending_down" | "stalled" | "boss_failures";

export interface AtRiskStudent {
  /// Always anonymized. The professor must explicitly call the
  /// deanonymize API to see real names; that fires an audit event.
  anonId: string;
  /// SHA-256 hash of (courseId + studentId). The deanonymize endpoint
  /// looks up the underlying user by re-hashing the cohort and matching.
  realIdHash: string;
  riskKind: AtRiskKind;
  riskNote: string; // "▼ 12 pts in 5 days"
  /// Set when the professor previously deanonymized this student.
  /// Surfaces as a small badge so they remember they've already looked.
  flagged: boolean;
}

// ─── Cohort-pause suppression ────────────────────────────────────────────

export type StrategistSuppressionReason = "exam_week";

export interface StrategistSuppression {
  reason: StrategistSuppressionReason;
  /// Title of the assessment that triggered the suppression.
  nextAssessmentTitle: string;
  /// Whole days until that assessment closes (0 = today).
  daysUntil: number;
}

// ─── Top-level snapshot payload ──────────────────────────────────────────

export interface CohortSnapshotPayload {
  studentN: number;
  generatedAt: string; // ISO
  /// Source-mix totals across all clusters (for /ops health tile).
  signalCounts: {
    memoryMisconceptions: number;
    errorTypeRecords: number;
  };
  misconceptionClusters: MisconceptionCluster[];
  predictedScoreDistribution: PredictedScoreDistribution[];
  conceptsAtRisk: ConceptAtRisk[];
  suggestedInterventions: SuggestedIntervention[];
  atRiskStudents: AtRiskStudent[];
  /// Pillar 10 — when set, the Class Strategist call was skipped this
  /// run because the cohort is in a high-stress window (exam closing
  /// imminently). Old snapshots predate this field; nullable.
  strategistSuppressed?: StrategistSuppression | null;
}
