"use client";

import { use, useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { SessionPlayer } from "@/components/features/session/SessionPlayer";
import { SessionStageOrchestrator } from "@/components/session/SessionStageOrchestrator";
import { V2StepIndicator } from "@/components/features/mastery-path/session/V2StepIndicator";
import type { ReflectionData } from "@/lib/types/session";

/**
 * Session route — Phase 10e.6 version-aware swap.
 *
 * Detects the session's `sessionVersion` via the lightweight
 * `/v3/[id]/version` endpoint, then renders either:
 *   - v3 (block-driven): SessionStageOrchestrator
 *   - v1/v2 (legacy phase-machine): SessionPlayer
 *
 * In-progress legacy sessions complete on the legacy player so we
 * don't yank a half-finished phase-machine session out from under
 * the student.
 */
export default function V2SessionPage({
  params,
}: {
  params: Promise<{ courseId: string; sessionId: string }>;
}) {
  const { courseId, sessionId } = use(params);
  const [version, setVersion] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(
          `/api/mastery-path/session/v3/${sessionId}/version`,
        );
        if (!r.ok) {
          if (!cancelled) setVersion(2); // fall back to legacy on 404/500
          return;
        }
        const j = (await r.json()) as { version: number };
        if (!cancelled) setVersion(j.version);
      } catch {
        if (!cancelled) setVersion(2);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const onReflectionSubmitted = useCallback(
    async (data: ReflectionData) => {
      await fetch("/api/mastery-path/reflect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sessionId,
          reflection: {
            hardest: data.hardest,
            nextAction: data.nextAction,
            teachBack: data.teachBack,
          },
        }),
        keepalive: true,
      }).catch(() => {});
    },
    [sessionId],
  );

  if (version === null) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="space-y-3 text-center">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-momentum" />
          <p className="text-sm text-ink-muted">Loading your session…</p>
        </div>
      </div>
    );
  }

  if (version === 3) {
    return (
      <SessionStageOrchestrator
        sessionId={sessionId}
        exitHref={`/student/courses/${courseId}/mastery-path/today`}
        onReflectionSubmitted={onReflectionSubmitted}
      />
    );
  }

  return (
    <SessionPlayer
      sessionId={sessionId}
      exitHref={`/student/courses/${courseId}/mastery-path/today`}
      topChrome={<V2StepIndicator sessionId={sessionId} />}
      onReflectionSubmitted={onReflectionSubmitted}
    />
  );
}
