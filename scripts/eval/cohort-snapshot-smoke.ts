/**
 * Phase 13 — pure-function smoke test for cohort sub-services.
 *
 * No DB, no LLM. Drives `dbscanCosine`, `aggregatePKnownByConcept`,
 * `aggregateErrorTypesByConcept`, `rankAtRiskStudents`, and the IRT-
 * based `predictAssessmentScore` / `binScoreDistribution` over fixture
 * data and asserts shape invariants. CI-safe.
 *
 * Run:
 *   npx tsx scripts/eval/cohort-snapshot-smoke.ts
 *
 * Exit codes:
 *   0 — all assertions held
 *   1 — any assertion failed
 */

import { dbscanCosine } from "../../src/lib/services/cohort/dbscan";
import {
  aggregatePKnownByConcept,
  aggregateErrorTypesByConcept,
  rankAtRiskStudents,
} from "../../src/lib/services/cohort/aggregations";
import {
  predictAssessmentScore,
  binScoreDistribution,
} from "../../src/lib/services/cohort/predict-exam-score";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`  ✗ ${msg}`);
    failed++;
  } else {
    console.log(`  ✓ ${msg}`);
  }
}

// ── DBSCAN: two well-separated clusters + 1 noise point ─────────────────
{
  console.log("[dbscan]");
  const points = [
    { id: "a1", vec: [1, 0, 0] },
    { id: "a2", vec: [0.99, 0.01, 0] },
    { id: "a3", vec: [0.98, 0.02, 0] },
    { id: "b1", vec: [0, 1, 0] },
    { id: "b2", vec: [0.01, 0.99, 0] },
    { id: "b3", vec: [0, 0.99, 0.02] },
    { id: "noise", vec: [0.5, 0.5, 0.7] },
  ];
  const result = dbscanCosine(points, 0.05, 3);
  assert(result.clusters.length === 2, "two clusters surface");
  assert(result.noisePointIds.includes("noise"), "noise point classified as noise");
}

// ── pKnown rollup ────────────────────────────────────────────────────────
{
  console.log("[aggregatePKnownByConcept]");
  const rollup = aggregatePKnownByConcept([
    { studentId: "s1", conceptId: "c1", pKnown: 0.8 },
    { studentId: "s2", conceptId: "c1", pKnown: 0.4 },
    { studentId: "s3", conceptId: "c1", pKnown: 0.5 },
    { studentId: "s1", conceptId: "c2", pKnown: 0.9 },
  ]);
  const c1 = rollup.find((r) => r.conceptId === "c1")!;
  assert(c1 !== undefined, "c1 in rollup");
  assert(Math.abs(c1.avgPKnown - 0.5666) < 0.01, "c1 avgPKnown ≈ 0.567");
  assert(Math.abs(c1.pctBelowProficient - 0.6666) < 0.01, "c1 pct<0.6 ≈ 0.667");
  assert(c1.studentN === 3, "c1 studentN === 3");
}

// ── errorType aggregation ────────────────────────────────────────────────
{
  console.log("[aggregateErrorTypesByConcept]");
  const out = aggregateErrorTypesByConcept([
    { studentId: "s1", conceptId: "c1", errorType: "CONCEPTUAL" },
    { studentId: "s2", conceptId: "c1", errorType: "CONCEPTUAL" },
    { studentId: "s2", conceptId: "c1", errorType: "CONCEPTUAL" }, // dup student
    { studentId: "s3", conceptId: "c1", errorType: "PROCEDURAL" },
    { studentId: "s4", conceptId: "c2", errorType: null }, // skipped
  ]);
  const c1c = out.find((r) => r.conceptId === "c1" && r.errorType === "CONCEPTUAL");
  assert(c1c !== undefined, "c1+CONCEPTUAL row exists");
  assert(c1c!.count === 3, "count includes duplicates");
  assert(c1c!.studentN === 2, "studentN dedups");
}

// ── At-risk ranking ──────────────────────────────────────────────────────
{
  console.log("[rankAtRiskStudents]");
  const ranked = rankAtRiskStudents(
    [
      { studentId: "stalled", pKnownDelta7d: 0, bossFailures7d: 0, daysSinceLastResponse: 8 },
      { studentId: "boss", pKnownDelta7d: -0.02, bossFailures7d: 4, daysSinceLastResponse: 0 },
      { studentId: "down", pKnownDelta7d: -0.15, bossFailures7d: 1, daysSinceLastResponse: 1 },
      { studentId: "fine", pKnownDelta7d: 0.05, bossFailures7d: 0, daysSinceLastResponse: 1 },
    ],
    10,
  );
  assert(ranked.find((r) => r.studentId === "fine") === undefined, "fine excluded");
  assert(ranked.length === 3, "three at-risk students surface");
}

// ── IRT prediction + binning ─────────────────────────────────────────────
{
  console.log("[predictAssessmentScore + binScoreDistribution]");
  const questions = [
    {
      id: "q1",
      points: 10,
      difficulty: "MEDIUM" as const,
      conceptIds: ["c1"],
      irtDifficulty: 0,
      irtDiscrimination: 1,
    },
    {
      id: "q2",
      points: 10,
      difficulty: "EASY" as const,
      conceptIds: ["c1"],
      irtDifficulty: -1,
      irtDiscrimination: 1,
    },
  ];
  const strong = predictAssessmentScore({
    questions,
    knowledgeStates: [{ conceptId: "c1", pKnown: 0.9 }],
  });
  const weak = predictAssessmentScore({
    questions,
    knowledgeStates: [{ conceptId: "c1", pKnown: 0.2 }],
  });
  assert(strong.expectedScore > weak.expectedScore, "high pKnown ⇒ higher predicted score");
  assert(strong.expectedScore <= 1 && strong.expectedScore >= 0, "strong score in [0,1]");

  const { bins, mean } = binScoreDistribution([0.1, 0.4, 0.4, 0.7, 0.95]);
  assert(bins.length === 10, "10 bins");
  assert(bins.reduce((acc, b) => acc + b.count, 0) === 5, "bin counts sum to N");
  assert(Math.abs(mean - 0.51) < 0.001, "mean computed correctly");
}

if (failed > 0) {
  console.error(`\n[fail] ${failed} assertion(s) failed`);
  process.exit(1);
}
console.log("\n[pass] all cohort smoke assertions held");
process.exit(0);
