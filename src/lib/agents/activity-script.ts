import type { AgentTrace } from "./types";
import { ACTIVITY_NARRATIVE } from "./tool-labels";

export type ScriptedEvent = {
  /// Tool key from TOOL_LABELS (real or synthetic, e.g. "__guardrail").
  name: string;
  /// Milliseconds from script start when this step begins.
  startMs: number;
  /// Duration this step is "active" before the next one begins.
  durationMs: number;
  /// Whether the step succeeded. False rendered with a warning indicator.
  ok: boolean;
};

const TARGET_TOTAL_MS = 2500;
/// Per-step floor. Sized so a fully synthetic 7-step replay (no real tool
/// timings) lands close to TARGET_TOTAL_MS instead of feeling rushed.
const MIN_STEP_MS = 320;

/**
 * Convert a stored agentTrace into a scripted replay used by the activity
 * overlay on cached page loads. Preserves relative durations from the trace so
 * a slow real run produces a slower replay (no fake-feeling identical replays).
 *
 * If the trace has fewer tool calls than the canonical narrative (which is
 * common — the planner doesn't call every tool every time), we synthesize
 * extra steps from `ACTIVITY_NARRATIVE` so the student always sees the full
 * 7-step story. Synthetic steps get equal slices of the leftover budget.
 */
export function replayTraceAsScript(trace: AgentTrace | null): ScriptedEvent[] {
  const realCalls = trace?.toolCalls ?? [];
  const realByName = new Map<string, { duration: number; ok: boolean }>();
  for (const c of realCalls) {
    if (realByName.has(c.name)) continue;
    realByName.set(c.name, { duration: c.durationMs, ok: !c.isError });
  }

  const realDurationsTotal = realCalls.reduce((acc, c) => acc + c.durationMs, 0);
  const scale = realDurationsTotal > 0 ? Math.min(1, TARGET_TOTAL_MS / realDurationsTotal) : 1;

  const steps = ACTIVITY_NARRATIVE.map((name) => {
    const real = realByName.get(name);
    if (real) {
      return { name, durationMs: Math.max(MIN_STEP_MS, Math.round(real.duration * scale)), ok: real.ok };
    }
    return { name, durationMs: MIN_STEP_MS, ok: true };
  });

  let cursor = 0;
  const out: ScriptedEvent[] = [];
  for (const s of steps) {
    out.push({ name: s.name, startMs: cursor, durationMs: s.durationMs, ok: s.ok });
    cursor += s.durationMs;
  }
  return out;
}
