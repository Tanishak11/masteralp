/**
 * Client-side helpers for the topic-card actions: Start, Skip, Make Easier,
 * Make Harder. Each posts to /api/mastery-path/topics/[id]/feedback. The
 * Start action additionally returns a sessionId that the caller can navigate
 * to.
 */

export type TopicFeedbackAction = "start" | "easier" | "harder" | "skip";

export type TopicFeedbackResult =
  | { ok: true; sessionId: string }
  | { ok: true }
  | { ok: false; error: string };

export async function sendTopicFeedback(
  conceptId: string,
  conceptName: string,
  action: TopicFeedbackAction,
  courseId: string,
): Promise<TopicFeedbackResult> {
  try {
    const res = await fetch(
      `/api/mastery-path/topics/${encodeURIComponent(conceptId)}/feedback`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, conceptName, courseId }),
      },
    );
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        error: typeof data.error === "string" ? data.error : `HTTP ${res.status}`,
      };
    }
    if (typeof data.sessionId === "string") {
      return { ok: true, sessionId: data.sessionId };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
