"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";

import { logger } from "@/lib/logger";
import type { SessionStateV3 } from "@/lib/types/session";

/**
 * PracticeButton — single-click "Practice this concept" for the Map.
 *
 * Mirrors the StartButton flow on /path: POST /api/mastery-path/session/v3/start,
 * receive `{ sessionId }`, navigate to `/session/[sessionId]`. Replaces the
 * stale `<Link href="…/session?conceptId=X" />` pattern that 404'd because
 * no page actually exists at that path — the route requires a sessionId
 * segment and a session must be created via the API first.
 *
 * Used by ConceptSheet (Practice this concept now / Practice in prereq chain)
 * and PrereqLadder (Practice rung + focus CTA).
 *
 * Defaults estimatedMinutes / questionCount to a quick 10-min / 5-question
 * drill — Map-launched practice doesn't have a Path-plan estimate to draw on.
 */
export function PracticeButton({
  courseId,
  conceptId,
  className,
  children,
  estimatedMinutes = 10,
  questionCount = 5,
  testId,
}: {
  courseId: string;
  conceptId: string;
  className?: string;
  children?: React.ReactNode;
  estimatedMinutes?: number;
  questionCount?: number;
  testId?: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errored, setErrored] = useState(false);

  async function start() {
    if (pending) return;
    setPending(true);
    setErrored(false);
    try {
      const r = await fetch("/api/mastery-path/session/v3/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          action: { conceptId, estimatedMinutes, questionCount },
        }),
      });
      if (!r.ok) {
        throw new Error(`HTTP ${r.status}`);
      }
      const state = (await r.json()) as SessionStateV3;
      router.push(
        `/student/courses/${courseId}/mastery-path/session/${state.sessionId}`,
      );
      // Don't clear pending — we're navigating away. The spinner stays
      // visible if the route change is delayed (correct UX).
    } catch (err) {
      logger.error("PracticeButton: session start failed", {
        courseId,
        conceptId,
        error: err instanceof Error ? err.message : String(err),
      });
      setErrored(true);
      setPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void start()}
      disabled={pending}
      data-testid={testId}
      aria-busy={pending}
      className={className}
    >
      {pending ? (
        <span className="inline-flex items-center gap-1.5">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          <span>Starting…</span>
        </span>
      ) : errored ? (
        <span className="inline-flex items-center gap-1.5">
          <AlertCircle className="h-3 w-3" aria-hidden="true" />
          <span>Retry</span>
        </span>
      ) : (
        children ?? "Practice"
      )}
    </button>
  );
}
