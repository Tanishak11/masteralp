import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { LRUCache } from "@/lib/cache/lru";
import { runAgent } from "./orchestrator";
import { buildToolRegistry } from "./tools";
import { pathPlannerAgent, pathPlannerOutputSchema, type PathPlannerOutput } from "./definitions/path-planner";
import type { AgentTrace } from "./types";

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 min
const lruCache = new LRUCache<{ payload: PathPlannerOutput; generatedAt: string }>(200);

function cacheKey(studentId: string, courseId: string): string {
  return `${studentId}:${courseId}`;
}

export type PathPlanResult = {
  payload: PathPlannerOutput;
  generatedAt: string;
  source: "lru" | "postgres" | "fresh";
  trace?: AgentTrace;
};

/**
 * Strip a possible ```json ... ``` fence and parse the agent's text output as
 * the path-planner schema. Throws if the model returned anything we can't use —
 * the caller decides whether to surface or retry.
 */
function parsePlannerText(text: string): PathPlannerOutput {
  const trimmed = text.trim();

  // Strip ```json ... ``` fence if present, then locate the first balanced
  // top-level JSON object — the model sometimes emits a preamble despite the
  // JSON-only instruction.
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

/**
 * Get the cached path plan for this student/course, or generate a fresh one if
 * none exists / it's expired / `force` is true.
 *
 * Two-tier cache: in-memory LRU first (per-pod, fastest), Postgres second
 * (durable across pods + restarts). On a Postgres hit we also warm the LRU.
 *
 * On agent failure we throw — the API route turns this into a typed error and
 * the UI shows "Atlas is thinking — retry" rather than a stale or fake plan.
 */
export async function getPathPlan(opts: {
  studentId: string;
  courseId: string;
  universityId?: string | null;
  force?: boolean;
}): Promise<PathPlanResult> {
  const { studentId, courseId, force } = opts;
  const key = cacheKey(studentId, courseId);

  if (!force) {
    const inMemory = lruCache.get(key);
    if (inMemory) {
      return { ...inMemory, source: "lru" };
    }
    const row = await db.pathPlanCache.findUnique({
      where: { studentId_courseId: { studentId, courseId } },
    });
    if (row && row.expiresAt > new Date()) {
      const parsed = pathPlannerOutputSchema.safeParse(row.payload);
      if (parsed.success) {
        const generatedAt = row.generatedAt.toISOString();
        lruCache.set(key, { payload: parsed.data, generatedAt }, row.expiresAt.getTime() - Date.now());
        // Surface the stored trace so the activity overlay can replay the
        // canonical 7-step narrative with real durations.
        const trace =
          row.agentTrace && typeof row.agentTrace === "object"
            ? (row.agentTrace as unknown as AgentTrace)
            : undefined;
        return { payload: parsed.data, generatedAt, source: "postgres", trace };
      }
      logger.warn("PathPlanCache row failed schema validation; regenerating", { studentId, courseId });
    }
  }

  const result = await runAgent({
    agent: pathPlannerAgent,
    ctx: { studentId, courseId, universityId: opts.universityId ?? null },
    toolRegistry: buildToolRegistry(),
    input:
      "Pick the best next action for this student in this course. Use your tools to gather data, then respond with ONLY the JSON object described in your instructions. No preamble, no analysis, no markdown — your entire final message must be the JSON object and nothing else.",
  });

  if (!result.text) {
    throw new Error("Path Planner returned empty text");
  }

  let payload: PathPlannerOutput;
  try {
    payload = parsePlannerText(result.text);
  } catch (err) {
    logger.error("Path Planner output failed to parse", {
      studentId,
      courseId,
      error: err instanceof Error ? err.message : String(err),
      sample: result.text.slice(0, 400),
    });
    throw new Error("Path Planner returned malformed output");
  }

  const generatedAt = new Date();
  const expiresAt = new Date(generatedAt.getTime() + CACHE_TTL_MS);

  await db.pathPlanCache.upsert({
    where: { studentId_courseId: { studentId, courseId } },
    create: {
      studentId,
      courseId,
      payload: payload as unknown as object,
      agentTrace: result.trace as unknown as object,
      generatedAt,
      expiresAt,
    },
    update: {
      payload: payload as unknown as object,
      agentTrace: result.trace as unknown as object,
      generatedAt,
      expiresAt,
    },
  });

  const generatedAtStr = generatedAt.toISOString();
  lruCache.set(key, { payload, generatedAt: generatedAtStr }, CACHE_TTL_MS);
  return { payload, generatedAt: generatedAtStr, source: "fresh", trace: result.trace };
}

/** For tests / explicit invalidation. */
export function clearPathPlanLRU(): void {
  // crude but only used in tests
  for (const k of (lruCache as unknown as { store: Map<string, unknown> }).store.keys()) {
    lruCache.delete(k);
  }
}
