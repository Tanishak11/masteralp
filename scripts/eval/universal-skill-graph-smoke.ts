/**
 * Phase 15 — pure-function smoke test for the Universal Skill Graph.
 *
 * No DB, no LLM. Drives the deterministic core of the rollup +
 * onboarding-boost path against synthetic inputs and asserts
 * shape/range invariants. The DB-touching wrappers
 * (`recomputeUniversalRollupsForStudent`, `linkConceptToUniversal`,
 * `loadInitialParamsForStudent`, etc.) are not exercised here — those
 * are the domain of the integration tests / preview smoke since they
 * require a live Postgres + pgvector + the OpenAI embedding API.
 *
 * Run:
 *   npx tsx scripts/eval/universal-skill-graph-smoke.ts
 *
 * Exit codes:
 *   0 — all assertions held
 *   1 — any assertion failed
 */

import {
  clampPriorForBkt,
  recencyWeight,
  rollupPKnown,
} from "../../src/lib/services/universal-skill-graph";
import type { ContributingRow } from "../../src/lib/types/universal-skill";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`  ✗ ${msg}`);
    failed++;
  } else {
    console.log(`  ✓ ${msg}`);
  }
}

// ── recencyWeight: half-life + monotonicity ─────────────────────────────
{
  console.log("[recencyWeight]");
  assert(recencyWeight(0) === 1, "recencyWeight(0) === 1 (no decay today)");
  assert(
    Math.abs(recencyWeight(30) - 0.5) < 1e-9,
    "recencyWeight(30) ≈ 0.5 (one half-life)",
  );
  assert(
    Math.abs(recencyWeight(60) - 0.25) < 1e-9,
    "recencyWeight(60) ≈ 0.25 (two half-lives)",
  );
  assert(
    recencyWeight(10) > recencyWeight(40),
    "recencyWeight is monotonically decreasing in days",
  );
  assert(
    recencyWeight(-5) === 1,
    "recencyWeight clamps negative input to 1 (clock skew safety)",
  );
}

// ── rollupPKnown: edge cases + confidence weighting ─────────────────────
{
  console.log("[rollupPKnown empty]");
  const empty = rollupPKnown([]);
  assert(empty.pKnown === 0, "empty input → pKnown=0");
  assert(empty.recencyDays === Infinity, "empty input → recencyDays=Infinity");
  assert(empty.evidence.length === 0, "empty input → no evidence");
}
{
  console.log("[rollupPKnown single]");
  const rows: ContributingRow[] = [
    {
      conceptId: "c1",
      courseId: "co1",
      pKnown: 0.7,
      daysSinceUpdate: 0,
      mappingConfidence: 1,
    },
  ];
  const r = rollupPKnown(rows);
  assert(Math.abs(r.pKnown - 0.7) < 1e-9, "single fresh row → exact pKnown");
  assert(r.recencyDays === 0, "single row → recencyDays = 0");
  assert(
    Math.abs(r.evidence[0].weight - 1) < 1e-9,
    "single row → weight = 1.0",
  );
}
{
  console.log("[rollupPKnown confidence-weighted]");
  // High-confidence 0.5 should outrank a low-confidence 1.0.
  const rows: ContributingRow[] = [
    {
      conceptId: "c1",
      courseId: "co1",
      pKnown: 0.5,
      daysSinceUpdate: 0,
      mappingConfidence: 1.0,
    },
    {
      conceptId: "c2",
      courseId: "co2",
      pKnown: 1.0,
      daysSinceUpdate: 0,
      mappingConfidence: 0.1,
    },
  ];
  const r = rollupPKnown(rows);
  // weighted avg: (0.5*1.0 + 1.0*0.1) / 1.1 = 0.6 / 1.1 ≈ 0.545
  assert(
    Math.abs(r.pKnown - 0.6 / 1.1) < 1e-6,
    "confidence-weighted blend matches arithmetic",
  );
  assert(r.evidence[0].weight > r.evidence[1].weight, "high-confidence row gets larger weight share");
}
{
  console.log("[rollupPKnown recency-weighted]");
  // Same pKnown but different recencies: the fresh row dominates.
  const fresh: ContributingRow = {
    conceptId: "c1",
    courseId: "co1",
    pKnown: 0.9,
    daysSinceUpdate: 0,
    mappingConfidence: 1,
  };
  const stale: ContributingRow = {
    conceptId: "c2",
    courseId: "co2",
    pKnown: 0.1,
    daysSinceUpdate: 180, // 6 half-lives ⇒ ~1/64 weight
    mappingConfidence: 1,
  };
  const r = rollupPKnown([fresh, stale]);
  assert(r.pKnown > 0.85, "fresh row dominates a heavily-decayed stale one");
  assert(r.recencyDays === 0, "recencyDays clamps to min across contributors");
  assert(
    r.evidence[0].weight > r.evidence[1].weight * 30,
    "fresh row weight ≫ 6-half-life stale weight",
  );
}
{
  console.log("[rollupPKnown evidence-weights sum to 1]");
  const rows: ContributingRow[] = [
    { conceptId: "a", courseId: "ca", pKnown: 0.4, daysSinceUpdate: 5, mappingConfidence: 0.9 },
    { conceptId: "b", courseId: "cb", pKnown: 0.6, daysSinceUpdate: 12, mappingConfidence: 0.85 },
    { conceptId: "c", courseId: "cc", pKnown: 0.7, daysSinceUpdate: 22, mappingConfidence: 0.95 },
  ];
  const r = rollupPKnown(rows);
  const sumW = r.evidence.reduce((acc, e) => acc + e.weight, 0);
  assert(Math.abs(sumW - 1) < 1e-9, "evidence weights normalize to 1");
}

// ── clampPriorForBkt: respects [0.1, 0.85] band ─────────────────────────
{
  console.log("[clampPriorForBkt]");
  assert(clampPriorForBkt(0.5) === 0.5, "in-band value returned unchanged");
  assert(clampPriorForBkt(0.0) === 0.1, "below floor → clamped to 0.1");
  assert(clampPriorForBkt(0.95) === 0.85, "above ceiling → clamped to 0.85");
  assert(clampPriorForBkt(0.85) === 0.85, "at ceiling → ceiling");
  assert(clampPriorForBkt(0.1) === 0.1, "at floor → floor");
}

// ── End-to-end: onboarding-boost shape ──────────────────────────────────
{
  console.log("[onboarding-boost shape]");
  // Synthetic: a student with strong cross-course mastery (universal
  // pKnown of 0.92) enrolling in a course where one Concept maps to
  // that universal. The seed prior should land at 0.85 (clamped from
  // 0.92), well above the cohort default.
  const universalPKnown = 0.92;
  const clamped = clampPriorForBkt(universalPKnown);
  assert(clamped === 0.85, "0.92 universal pKnown → 0.85 BKT prior");

  // And a student with weak cross-course evidence: pKnown 0.05.
  // Should clamp up to 0.10 (floor) — never seed at 0.0 because that
  // makes BKT treat early correct answers as guesses.
  assert(
    clampPriorForBkt(0.05) === 0.1,
    "0.05 universal pKnown → 0.10 floor (BKT-safe)",
  );
}

if (failed > 0) {
  console.error(`\n[fail] ${failed} assertion(s) failed`);
  process.exit(1);
}
console.log("\n[pass] all universal-skill-graph smoke assertions held");
process.exit(0);
