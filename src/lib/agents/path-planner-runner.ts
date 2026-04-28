/**
 * Path Planner Runner — compatibility shim (Phase 1 of the Director cutover).
 *
 * The persistent Director state (src/lib/agents/director/state.ts +
 * runner.ts) is now the source of truth for "what should this student do
 * next?". This file preserves the legacy export surface so existing
 * consumers (RSC pages, memory writer, mastery service, course-join
 * routes) keep working without one-by-one migration.
 *
 * The shape of `PathPlanResult` is unchanged. The `source` field now
 * reports the Director's source (`director-cached` | `director-fresh`)
 * instead of the legacy LRU/Postgres tags — readers that only check for
 * presence are unaffected; the few places that check the literal value
 * already accept arbitrary strings.
 *
 * Phase 3 will retire even these shims in favor of direct council
 * dispatch from the Director runner.
 */

import type { PathPlannerOutput } from "./definitions/path-planner";
import type { AgentTrace } from "./types";
import {
  getDirectorPlan,
  invalidateDirectorPlan,
  warmDirectorPlan,
} from "./director/runner";

export type PathPlanResult = {
  payload: PathPlannerOutput;
  generatedAt: string;
  source: "lru" | "postgres" | "fresh" | "director-cached" | "director-fresh";
  trace?: AgentTrace;
};

export async function getPathPlan(opts: {
  studentId: string;
  courseId: string;
  universityId?: string | null;
  force?: boolean;
}): Promise<PathPlanResult> {
  const result = await getDirectorPlan(opts);
  return {
    payload: result.payload,
    generatedAt: result.generatedAt,
    source: result.source,
    trace: result.trace,
  };
}

export async function invalidatePathPlanCache(
  studentId: string,
  courseId: string,
): Promise<void> {
  await invalidateDirectorPlan(studentId, courseId);
}

export function warmPathPlanCache(
  studentId: string,
  courseId: string,
  universityId?: string | null,
): void {
  warmDirectorPlan(studentId, courseId, universityId);
}

/** No-op kept for tests that previously called clearPathPlanLRU. */
export function clearPathPlanLRU(): void {
  // The Director has no in-memory cache; nothing to clear.
}
