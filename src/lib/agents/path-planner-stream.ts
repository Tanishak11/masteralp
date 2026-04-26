import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { runAgentStream, type StreamEvent } from "./orchestrator-stream";
import { buildToolRegistry } from "./tools";
import {
  pathPlannerAgent,
  pathPlannerOutputSchema,
  type PathPlannerOutput,
} from "./definitions/path-planner";
import type { AgentContext, AgentTrace } from "./types";

const CACHE_TTL_MS = 30 * 60 * 1000;

/**
 * Strip a possible ```json fence and parse the agent's text output as the
 * path-planner schema. Mirrored from path-planner-runner.ts so both runners
 * stay in lockstep on parser quirks.
 */
function parsePlannerText(text: string): PathPlannerOutput {
  const trimmed = text.trim();
  const fenceStripped = trimmed.startsWith("```")
    ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "")
    : trimmed;
  const start = fenceStripped.indexOf("{");
  if (start === -1) throw new Error("no JSON object in planner output");
  let depth = 0;
  let inStr = false;
  let escape = false;
  let end = -1;
  for (let i = start; i < fenceStripped.length; i++) {
    const ch = fenceStripped[i];
    if (escape) { escape = false; continue; }
    if (ch === "\\") { escape = true; continue; }
    if (ch === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) { end = i; break; }
    }
  }
  if (end === -1) throw new Error("unbalanced JSON object in planner output");
  const obj: unknown = JSON.parse(fenceStripped.slice(start, end + 1));
  return pathPlannerOutputSchema.parse(obj);
}

export type PathStreamEvent =
  | StreamEvent
  | {
      kind: "payload";
      payload: PathPlannerOutput;
      generatedAt: string;
    };

/**
 * Streaming counterpart to getPathPlan(). Yields the same StreamEvents as
 * runAgentStream so the SSE route can forward them, plus a final `payload`
 * event after parse + persist succeeds. Persists the trace to PathPlanCache
 * exactly as the non-streaming runner does so the trace drawer (P5) sees the
 * same shape regardless of which path generated the row.
 *
 * On any failure (parse error, model error), yields an `error` event and
 * does not write to PathPlanCache — the next page load will retry through
 * getPathPlan() and surface a typed error.
 */
export async function* getPathPlanStream(opts: {
  studentId: string;
  courseId: string;
  universityId?: string | null;
}): AsyncGenerator<PathStreamEvent> {
  const { studentId, courseId } = opts;
  const ctx: AgentContext = {
    studentId,
    courseId,
    universityId: opts.universityId ?? null,
  };

  const trace: AgentTrace = {
    agentId: pathPlannerAgent.id,
    startedAt: new Date().toISOString(),
    completedAt: "",
    turns: 0,
    toolCalls: [],
    inputTokens: 0,
    outputTokens: 0,
    stopReason: null,
  };

  let textBuffer = "";
  let streamErrored = false;

  try {
    for await (const ev of runAgentStream({
      agent: pathPlannerAgent,
      ctx,
      toolRegistry: buildToolRegistry(),
      input:
        "Pick the best next action for this student in this course. Use your tools to gather data, then respond with ONLY the JSON object described in your instructions. No preamble, no analysis, no markdown — your entire final message must be the JSON object and nothing else.",
    })) {
      yield ev;
      switch (ev.kind) {
        case "tool_start":
          trace.turns += 1;
          break;
        case "tool_end":
          trace.toolCalls.push({
            name: ev.name,
            args: {},
            durationMs: ev.durationMs,
            isError: ev.isError,
          });
          break;
        case "text":
          textBuffer += ev.delta;
          break;
        case "done":
          trace.stopReason = ev.stopReason;
          break;
        case "error":
          streamErrored = true;
          break;
      }
    }

    if (streamErrored) return;

    if (!textBuffer) {
      yield { kind: "error", message: "Path Planner returned empty text" };
      return;
    }

    let payload: PathPlannerOutput;
    try {
      payload = parsePlannerText(textBuffer);
    } catch (err) {
      logger.error("Path Planner stream output failed to parse", {
        studentId,
        courseId,
        error: err instanceof Error ? err.message : String(err),
        sample: textBuffer.slice(0, 400),
      });
      yield { kind: "error", message: "Path Planner returned malformed output" };
      return;
    }

    trace.completedAt = new Date().toISOString();

    const generatedAt = new Date();
    const expiresAt = new Date(generatedAt.getTime() + CACHE_TTL_MS);

    await db.pathPlanCache.upsert({
      where: { studentId_courseId: { studentId, courseId } },
      create: {
        studentId,
        courseId,
        payload: payload as unknown as object,
        agentTrace: trace as unknown as object,
        generatedAt,
        expiresAt,
      },
      update: {
        payload: payload as unknown as object,
        agentTrace: trace as unknown as object,
        generatedAt,
        expiresAt,
      },
    });

    yield {
      kind: "payload",
      payload,
      generatedAt: generatedAt.toISOString(),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("Path Planner stream failed", { studentId, courseId, error: message });
    yield { kind: "error", message };
  }
}
