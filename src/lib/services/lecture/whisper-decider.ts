/**
 * Phase 14 — cheap server-side gate that decides whether to invoke the
 * Lecture Copilot agent at all. Pure function.
 *
 * Triggers (any one):
 *   - `pulse_drop`: trailing6m.n ≥ 5 AND (avg < 3.2 OR lowPct ≥ 0.3)
 *   - `silence`:    no transcript chunk in the last 30s
 *   - `concept_drift`: avg conceptScore over the last 60s < 0.4
 *   - `engagement`: trailing6m.n ≥ 5 AND avg ≥ 4.3 (rare positive ping)
 *
 * Fires at most once every 90s per session — rate-limited by the caller
 * via `lastFiredAt`. The function only returns the *candidate* trigger
 * kind; the LLM agent decides whether the card should actually go out.
 */

import type { PulseSummary, WhisperCardKind } from "@/lib/types/lecture";

export interface WhisperGateInputs {
  pulseSummary: PulseSummary;
  /// `now - lastChunkTs` in seconds; null when no chunks have arrived
  /// yet (e.g. session just started).
  secondsSinceLastChunk: number | null;
  /// Average concept-match score over the last 60s of chunks. Null
  /// when too few chunks to compute.
  recentConceptScoreAvg: number | null;
  /// `now - lastFireTs` in seconds; null when nothing fired yet.
  secondsSinceLastFire: number | null;
}

const FIRE_COOLDOWN_S = 90;

export function decideWhisperTrigger(
  args: WhisperGateInputs,
): WhisperCardKind | null {
  if (args.secondsSinceLastFire !== null && args.secondsSinceLastFire < FIRE_COOLDOWN_S) {
    return null;
  }

  const t = args.pulseSummary.trailing6m;

  if (t.n >= 5 && (t.avg < 3.2 || t.lowPct >= 0.3)) {
    return "pulse_drop";
  }
  if (args.secondsSinceLastChunk !== null && args.secondsSinceLastChunk >= 30) {
    return "silence";
  }
  if (
    args.recentConceptScoreAvg !== null &&
    args.recentConceptScoreAvg < 0.4
  ) {
    return "concept_drift";
  }
  if (t.n >= 5 && t.avg >= 4.3) {
    return "engagement";
  }
  return null;
}
