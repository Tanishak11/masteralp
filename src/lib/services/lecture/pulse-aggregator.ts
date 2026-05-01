/**
 * Phase 14 — pulse-aggregator. Pure functions.
 *
 * Takes raw `LecturePulse` rows and the session's `startedAt` and
 * produces the rolling minute-by-minute summary + a trailing-6m
 * window the whisper-decider gates on.
 */

import type { PulseSummary, PulseMinuteSummary } from "@/lib/types/lecture";

export interface PulseRow {
  ts: Date;
  rating: number;
}

const TRAILING_MINUTES = 6;

export function aggregatePulses(args: {
  pulses: PulseRow[];
  startedAt: Date;
  /// "now" — defaults to the latest pulse, or `startedAt` when empty.
  now?: Date;
}): PulseSummary {
  const startMs = args.startedAt.getTime();
  const now = args.now ?? (args.pulses.length > 0 ? new Date(Math.max(...args.pulses.map((p) => p.ts.getTime()))) : args.startedAt);

  const byMinute = new Map<number, { sum: number; n: number; nLow: number }>();
  for (const p of args.pulses) {
    const minute = Math.floor((p.ts.getTime() - startMs) / 60_000);
    if (minute < 0) continue;
    const b = byMinute.get(minute) ?? { sum: 0, n: 0, nLow: 0 };
    b.sum += p.rating;
    b.n++;
    if (p.rating <= 2) b.nLow++;
    byMinute.set(minute, b);
  }

  const minutes: PulseMinuteSummary[] = [];
  for (const [minute, b] of byMinute) {
    minutes.push({
      minute,
      n: b.n,
      avg: b.n > 0 ? b.sum / b.n : 0,
      lowPct: b.n > 0 ? b.nLow / b.n : 0,
    });
  }
  minutes.sort((a, b) => a.minute - b.minute);

  const trailingCutoff = now.getTime() - TRAILING_MINUTES * 60_000;
  const trailingPulses = args.pulses.filter(
    (p) => p.ts.getTime() >= trailingCutoff,
  );
  const trailingN = trailingPulses.length;
  const trailingSum = trailingPulses.reduce((a, p) => a + p.rating, 0);
  const trailingLow = trailingPulses.filter((p) => p.rating <= 2).length;

  return {
    minutes,
    trailing6m: {
      n: trailingN,
      avg: trailingN > 0 ? trailingSum / trailingN : 0,
      lowPct: trailingN > 0 ? trailingLow / trailingN : 0,
    },
  };
}
