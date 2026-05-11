/**
 * Client-side fire-and-forget event tracker for UI signals that need to
 * land in `LearningEvent`. Posts to `/api/student/learning-event`, which
 * authenticates the call, derives the userId from the session, and
 * forwards to `logEvent()`.
 *
 * V2.1 Q6/Q7 scope only — two helpers exported for the two shapes the
 * API route currently accepts. Keep the helpers explicit (not a generic
 * `track(type, payload)`) so it's obvious which events can be emitted
 * client-side and so callers can't drift the payload shape.
 *
 * Errors are swallowed by design: instrumentation must never break the
 * user's session.
 */

const ENDPOINT = "/api/student/learning-event";

function post(body: unknown): void {
  if (typeof window === "undefined") return;
  void fetch(ENDPOINT, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    // keepalive lets the request survive a tab close (cheap, single
    // small POST — under the 64KB keepalive cap).
    keepalive: true,
  }).catch(() => {
    // Intentionally swallow — instrumentation is non-essential.
  });
}

/**
 * Q7 — student opened the reasoning drawer ("Why this") on the path page.
 * Stored as `EXPLANATION_VIEWED` with `payload.source = "reasoning_drawer_open"`.
 */
export function trackReasoningDrawerOpened(args: { courseId: string }): void {
  post({
    type: "EXPLANATION_VIEWED",
    courseId: args.courseId,
    payload: {
      source: "reasoning_drawer_open",
      surface: "path_page",
    },
  });
}

/**
 * Q6 — student clicked a material-reference chip. Stored as
 * `MATERIAL_VIEWED` with `payload.source = "reasoning_drawer_chip"`.
 *
 * Only emitted from the reasoning drawer surface. The analysis-card surface
 * is left without telemetry today (out of scope for this PR).
 */
export function trackMaterialReferenceChipClicked(args: {
  chunkId: string;
  materialTitle: string;
}): void {
  post({
    type: "MATERIAL_VIEWED",
    payload: {
      source: "reasoning_drawer_chip",
      surface: "reasoning_drawer",
      chunkId: args.chunkId,
      materialTitle: args.materialTitle,
    },
  });
}
