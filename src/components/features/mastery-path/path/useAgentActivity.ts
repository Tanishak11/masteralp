"use client";

import { useEffect, useRef, useState } from "react";

import { ACTIVITY_NARRATIVE } from "@/lib/agents/tool-labels";
import { replayTraceAsScript, type ScriptedEvent } from "@/lib/agents/activity-script";
import type { AgentTrace } from "@/lib/agents/types";
import type { PathStreamEvent } from "@/lib/agents/path-planner-stream";
import type { PathPlannerOutput } from "@/lib/agents/definitions/path-planner";

export type ActivityStepStatus = "pending" | "active" | "done" | "error";
export type ActivityStreamStatus = "idle" | "streaming" | "done" | "error";

export type ActivityStep = {
  /// Tool key (real or synthetic) — looked up against TOOL_LABELS for the label.
  name: string;
  status: ActivityStepStatus;
};

type LiveResult = {
  steps: ActivityStep[];
  status: ActivityStreamStatus;
  payload: PathPlannerOutput | null;
  error: string | null;
};

const INITIAL_STEPS: ActivityStep[] = ACTIVITY_NARRATIVE.map((name) => ({
  name,
  status: "pending" as const,
}));

function withStatus(
  steps: ActivityStep[],
  name: string,
  status: ActivityStepStatus,
): ActivityStep[] {
  const idx = steps.findIndex((s) => s.name === name);
  if (idx === -1) return steps;
  const next = steps.slice();
  next[idx] = { name, status };
  return next;
}

function advanceTo(
  steps: ActivityStep[],
  targetName: string,
): ActivityStep[] {
  // Mark every step up to targetName as "done", set targetName itself to "active".
  // Use the canonical narrative order — agents may emit the events in a slightly
  // different order than ACTIVITY_NARRATIVE (e.g. `memory_read` could come before
  // the synthetic `__syllabus_read`), but the overlay should still feel sequential.
  const targetIdx = steps.findIndex((s) => s.name === targetName);
  if (targetIdx === -1) return steps;
  return steps.map((s, i) => {
    if (i < targetIdx) {
      // Don't downgrade an "active" or already-"done" earlier step.
      return s.status === "pending" ? { ...s, status: "done" } : s;
    }
    if (i === targetIdx) return { ...s, status: "active" };
    return s;
  });
}

/**
 * Drives the activity overlay during a live SSE-backed path-planner generation.
 *
 * Connects to /api/mastery-path/plan/stream via fetch+ReadableStream (not
 * EventSource — NextAuth cookies don't survive a default EventSource connect on
 * Vercel) and translates the stream's events into ActivityStep state.
 *
 * The hook does not start automatically: pass `enabled: true` only when the
 * client decides a live run is needed. Returns the final `payload` so the
 * caller can hand it off to the existing JourneyPath renderer once the run
 * completes.
 */
export function useLiveAgentActivity(opts: { enabled: boolean; courseId: string }): LiveResult {
  const { enabled, courseId } = opts;
  const [steps, setSteps] = useState<ActivityStep[]>(INITIAL_STEPS);
  const [status, setStatus] = useState<ActivityStreamStatus>("idle");
  const [payload, setPayload] = useState<PathPlannerOutput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (!enabled || startedRef.current) return;
    startedRef.current = true;

    const controller = new AbortController();
    setStatus("streaming");

    void (async () => {
      try {
        const res = await fetch(`/api/mastery-path/plan/stream?courseId=${encodeURIComponent(courseId)}`, {
          method: "GET",
          signal: controller.signal,
          credentials: "include",
          headers: { Accept: "text/event-stream" },
          cache: "no-store",
        });
        if (!res.ok || !res.body) {
          throw new Error(`stream HTTP ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          // SSE messages are separated by `\n\n`. Process complete frames; the
          // remainder stays in the buffer until the next chunk arrives.
          let idx = buffer.indexOf("\n\n");
          while (idx !== -1) {
            const frame = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            const data = parseSseFrame(frame);
            if (data) applyEvent(data);
            idx = buffer.indexOf("\n\n");
          }
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : String(err));
        setStatus("error");
      }
    })();

    function applyEvent(ev: PathStreamEvent) {
      switch (ev.kind) {
        case "tool_start":
          setSteps((s) => advanceTo(s, ev.name));
          break;
        case "tool_end":
          setSteps((s) =>
            withStatus(s, ev.name, ev.isError ? "error" : "done"),
          );
          break;
        case "guardrail_start":
          setSteps((s) => advanceTo(s, "__guardrail"));
          break;
        case "guardrail_end":
          setSteps((s) =>
            withStatus(s, "__guardrail", ev.ok ? "done" : "error"),
          );
          break;
        case "text":
          // Path planner doesn't stream user-visible text — but it does emit
          // text deltas while it's reasoning between tool calls. Treat the
          // first text delta after tools as the "Planning" step lighting up.
          setSteps((s) => advanceTo(s, "__planner_thinking"));
          break;
        case "done":
          // Mark anything still pending or active as done. The payload event
          // may arrive after this; the overlay can stay on the final step
          // until the payload swap happens.
          setSteps((s) =>
            s.map((step) =>
              step.status === "pending" || step.status === "active"
                ? { ...step, status: "done" }
                : step,
            ),
          );
          break;
        case "payload":
          setPayload(ev.payload);
          setStatus("done");
          break;
        case "error":
          setError(ev.message);
          setStatus("error");
          break;
        case "guardrail":
          // The guardrail blocked the response. Surface as an error on that step.
          setSteps((s) => withStatus(s, "__guardrail", "error"));
          break;
      }
    }

    return () => {
      controller.abort();
    };
  }, [enabled, courseId]);

  return { steps, status, payload, error };
}

type ReplayResult = {
  steps: ActivityStep[];
  status: ActivityStreamStatus;
};

/**
 * Drives the overlay from a stored AgentTrace using setTimeouts. Used on warm
 * page loads where the plan is already cached — the student still sees a quick
 * narration of "what just happened" so the agent presence stays visible.
 */
export function useReplayAgentActivity(opts: {
  enabled: boolean;
  trace: AgentTrace | null;
}): ReplayResult {
  const { enabled, trace } = opts;
  const [steps, setSteps] = useState<ActivityStep[]>(INITIAL_STEPS);
  const [status, setStatus] = useState<ActivityStreamStatus>("idle");

  useEffect(() => {
    if (!enabled) return;
    const script: ScriptedEvent[] = replayTraceAsScript(trace);
    const timeouts: ReturnType<typeof setTimeout>[] = [];

    // Defer the "streaming" status update past the effect body to avoid
    // tripping react-hooks/set-state-in-effect.
    const startTask = setTimeout(() => setStatus("streaming"), 0);

    for (let i = 0; i < script.length; i += 1) {
      const step = script[i];
      timeouts.push(
        setTimeout(() => {
          setSteps((s) => advanceTo(s, step.name));
        }, step.startMs),
      );
      timeouts.push(
        setTimeout(() => {
          setSteps((s) => withStatus(s, step.name, step.ok ? "done" : "error"));
          if (i === script.length - 1) setStatus("done");
        }, step.startMs + step.durationMs),
      );
    }

    return () => {
      clearTimeout(startTask);
      for (const t of timeouts) clearTimeout(t);
    };
  }, [enabled, trace]);

  return { steps, status };
}

function parseSseFrame(frame: string): PathStreamEvent | null {
  // Frames look like `event: tool_start\ndata: {...}`. We only need `data`
  // since each PathStreamEvent embeds its `kind`.
  const lines = frame.split("\n");
  for (const line of lines) {
    if (line.startsWith("data:")) {
      const json = line.slice(5).trim();
      if (!json) return null;
      try {
        return JSON.parse(json) as PathStreamEvent;
      } catch {
        return null;
      }
    }
  }
  return null;
}
