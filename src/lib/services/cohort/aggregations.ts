/**
 * Phase 13 — pure aggregation helpers used by the cohort orchestrator.
 *
 * All functions are deterministic + side-effect-free so they unit-test
 * cleanly. Persistence + DB queries live in `cohort-intelligence.ts`.
 */

import type { ConceptRiskSeverity } from "@/lib/types/cohort";

// ─── Per-concept BKT rollup ──────────────────────────────────────────────

export interface ConceptPKnownRollup {
  conceptId: string;
  avgPKnown: number;
  pctBelowProficient: number;
  studentN: number;
}

/**
 * Roll up per-(student, concept) BKT posteriors into per-concept cohort
 * stats. `belowProficient` threshold is 0.6 — matches the brief.
 */
export function aggregatePKnownByConcept(
  rows: { studentId: string; conceptId: string; pKnown: number }[],
): ConceptPKnownRollup[] {
  const buckets = new Map<
    string,
    { sum: number; n: number; nBelow: number }
  >();
  const PROFICIENT_FLOOR = 0.6;

  for (const r of rows) {
    const b = buckets.get(r.conceptId) ?? { sum: 0, n: 0, nBelow: 0 };
    b.sum += r.pKnown;
    b.n++;
    if (r.pKnown < PROFICIENT_FLOOR) b.nBelow++;
    buckets.set(r.conceptId, b);
  }

  const out: ConceptPKnownRollup[] = [];
  for (const [conceptId, b] of buckets) {
    out.push({
      conceptId,
      avgPKnown: b.n > 0 ? b.sum / b.n : 0,
      pctBelowProficient: b.n > 0 ? b.nBelow / b.n : 0,
      studentN: b.n,
    });
  }
  // Lowest-mastery concepts first — matches the dashboard sort order.
  out.sort((a, b) => a.avgPKnown - b.avgPKnown);
  return out;
}

// ─── Concept-at-risk severity ────────────────────────────────────────────

export function deriveRiskSeverity(args: {
  avgPKnown: number;
  pctBelowProficient: number;
  daysUntilExam: number | null;
}): ConceptRiskSeverity {
  // Brief: >25% below proficient + exam in <14d ⇒ high. Below proficient
  // generally + exam imminent ⇒ medium. Otherwise low.
  if (args.daysUntilExam !== null && args.daysUntilExam <= 14) {
    if (args.pctBelowProficient >= 0.25) return "high";
    if (args.avgPKnown < 0.5) return "medium";
  }
  if (args.pctBelowProficient >= 0.4) return "medium";
  return "low";
}

// ─── Error-type cohort frequency ────────────────────────────────────────

export interface ErrorTypeRollup {
  conceptId: string;
  errorType: string;
  count: number;
  /// Number of distinct students that exhibited this combo. Useful as a
  /// secondary cluster signal alongside AgentMemory embeddings.
  studentN: number;
}

export function aggregateErrorTypesByConcept(
  rows: {
    studentId: string;
    conceptId: string;
    errorType: string | null;
  }[],
): ErrorTypeRollup[] {
  const buckets = new Map<
    string,
    { count: number; students: Set<string> }
  >();
  for (const r of rows) {
    if (!r.errorType) continue;
    const key = `${r.conceptId}::${r.errorType}`;
    const b = buckets.get(key) ?? { count: 0, students: new Set<string>() };
    b.count++;
    b.students.add(r.studentId);
    buckets.set(key, b);
  }
  const out: ErrorTypeRollup[] = [];
  for (const [key, b] of buckets) {
    const [conceptId, errorType] = key.split("::");
    out.push({
      conceptId,
      errorType,
      count: b.count,
      studentN: b.students.size,
    });
  }
  out.sort((a, b) => b.count - a.count);
  return out;
}

// ─── At-risk student ranking ────────────────────────────────────────────

export interface AtRiskCandidate {
  studentId: string;
  /// Computed pKnown delta over the trailing window (negative = trending
  /// down). Driven by `KnowledgeState.history` walk in the orchestrator.
  pKnownDelta7d: number;
  /// Trailing 7d average #wrong-on-boss-check. Boss failures are the
  /// strongest "in trouble" signal we have today.
  bossFailures7d: number;
  /// Days since the student answered any session question.
  daysSinceLastResponse: number | null;
}

export interface RankedAtRiskStudent {
  studentId: string;
  riskKind: "trending_down" | "stalled" | "boss_failures";
  riskNote: string;
  riskScore: number; // higher = more urgent; for sort
}

export function rankAtRiskStudents(
  candidates: AtRiskCandidate[],
  topN: number = 10,
): RankedAtRiskStudent[] {
  const ranked: RankedAtRiskStudent[] = candidates.map((c) => {
    const reasons: { kind: RankedAtRiskStudent["riskKind"]; score: number; note: string }[] = [];

    if (c.daysSinceLastResponse !== null && c.daysSinceLastResponse >= 4) {
      reasons.push({
        kind: "stalled",
        score: 0.5 + Math.min(0.5, (c.daysSinceLastResponse - 4) / 14),
        note: `stalled ${c.daysSinceLastResponse}d`,
      });
    }
    if (c.bossFailures7d >= 2) {
      reasons.push({
        kind: "boss_failures",
        score: 0.4 + Math.min(0.6, c.bossFailures7d / 5),
        note: `${c.bossFailures7d} boss-checks failed in 7d`,
      });
    }
    if (c.pKnownDelta7d < -0.05) {
      const pts = Math.round(-c.pKnownDelta7d * 100);
      reasons.push({
        kind: "trending_down",
        score: 0.3 + Math.min(0.7, -c.pKnownDelta7d * 5),
        note: `▼ ${pts} pts in 7d`,
      });
    }

    if (reasons.length === 0) {
      return {
        studentId: c.studentId,
        riskKind: "stalled" as const,
        riskNote: "borderline",
        riskScore: 0,
      };
    }
    reasons.sort((a, b) => b.score - a.score);
    const top = reasons[0];
    return {
      studentId: c.studentId,
      riskKind: top.kind,
      riskNote: top.note,
      riskScore: top.score,
    };
  });
  ranked.sort((a, b) => b.riskScore - a.riskScore);
  return ranked.filter((r) => r.riskScore > 0).slice(0, topN);
}
