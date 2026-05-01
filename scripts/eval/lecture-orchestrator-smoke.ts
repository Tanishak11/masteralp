/**
 * Phase 14 — pure-function smoke for lecture sub-services.
 *
 * No DB, no LLM. Drives `aggregatePulses` + `decideWhisperTrigger`
 * over synthetic fixtures and asserts shape invariants. CI-safe.
 *
 * Run:
 *   npx tsx scripts/eval/lecture-orchestrator-smoke.ts
 */

import { aggregatePulses } from "../../src/lib/services/lecture/pulse-aggregator";
import { decideWhisperTrigger } from "../../src/lib/services/lecture/whisper-decider";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`  ✗ ${msg}`);
    failed++;
  } else {
    console.log(`  ✓ ${msg}`);
  }
}

// ── Pulse aggregator ─────────────────────────────────────────────────────
{
  console.log("[aggregatePulses]");
  const startedAt = new Date("2026-04-29T15:00:00Z");
  const pulses = [
    { ts: new Date("2026-04-29T15:00:30Z"), rating: 5 },
    { ts: new Date("2026-04-29T15:01:10Z"), rating: 4 },
    { ts: new Date("2026-04-29T15:02:30Z"), rating: 2 },
    { ts: new Date("2026-04-29T15:02:45Z"), rating: 1 },
    { ts: new Date("2026-04-29T15:05:00Z"), rating: 3 },
  ];
  const summary = aggregatePulses({
    pulses,
    startedAt,
    now: new Date("2026-04-29T15:05:00Z"),
  });
  assert(summary.minutes.length >= 3, "minutes summarized");
  assert(summary.trailing6m.n === 5, "trailing window includes all 5");
  assert(Math.abs(summary.trailing6m.avg - 3) < 0.01, "trailing avg = 3");
  assert(Math.abs(summary.trailing6m.lowPct - 0.4) < 0.01, "lowPct = 0.4 (2 of 5 ≤2)");
}

// ── Whisper decider ──────────────────────────────────────────────────────
{
  console.log("[decideWhisperTrigger]");
  // Pulse drop
  let kind = decideWhisperTrigger({
    pulseSummary: {
      minutes: [],
      trailing6m: { n: 6, avg: 2.8, lowPct: 0.5 },
    },
    secondsSinceLastChunk: 5,
    recentConceptScoreAvg: 0.7,
    secondsSinceLastFire: null,
  });
  assert(kind === "pulse_drop", "pulse_drop fires when avg<3.2 and n≥5");

  // Cooldown holds
  kind = decideWhisperTrigger({
    pulseSummary: {
      minutes: [],
      trailing6m: { n: 6, avg: 2.8, lowPct: 0.5 },
    },
    secondsSinceLastChunk: 5,
    recentConceptScoreAvg: 0.7,
    secondsSinceLastFire: 30,
  });
  assert(kind === null, "cooldown blocks consecutive fires");

  // Silence
  kind = decideWhisperTrigger({
    pulseSummary: {
      minutes: [],
      trailing6m: { n: 0, avg: 0, lowPct: 0 },
    },
    secondsSinceLastChunk: 45,
    recentConceptScoreAvg: null,
    secondsSinceLastFire: null,
  });
  assert(kind === "silence", "silence fires after 30s no chunk");

  // Concept drift
  kind = decideWhisperTrigger({
    pulseSummary: {
      minutes: [],
      trailing6m: { n: 0, avg: 0, lowPct: 0 },
    },
    secondsSinceLastChunk: 5,
    recentConceptScoreAvg: 0.25,
    secondsSinceLastFire: null,
  });
  assert(kind === "concept_drift", "concept_drift fires when avg score <0.4");

  // Engagement
  kind = decideWhisperTrigger({
    pulseSummary: {
      minutes: [],
      trailing6m: { n: 6, avg: 4.5, lowPct: 0 },
    },
    secondsSinceLastChunk: 5,
    recentConceptScoreAvg: 0.7,
    secondsSinceLastFire: null,
  });
  assert(kind === "engagement", "engagement fires on positive spike");

  // No trigger (healthy)
  kind = decideWhisperTrigger({
    pulseSummary: {
      minutes: [],
      trailing6m: { n: 4, avg: 3.6, lowPct: 0.1 },
    },
    secondsSinceLastChunk: 5,
    recentConceptScoreAvg: 0.7,
    secondsSinceLastFire: null,
  });
  assert(kind === null, "no trigger on healthy data");
}

if (failed > 0) {
  console.error(`\n[fail] ${failed} assertion(s) failed`);
  process.exit(1);
}
console.log("\n[pass] all lecture orchestrator smoke assertions held");
process.exit(0);
