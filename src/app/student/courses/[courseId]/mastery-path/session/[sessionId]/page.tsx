"use client";

import { use, useCallback } from "react";
import { SessionPlayer } from "@/components/features/session/SessionPlayer";
import { V2StepIndicator } from "@/components/features/mastery-path/session/V2StepIndicator";
import type { ReflectionData } from "@/lib/types/session";

export default function V2SessionPage({
  params,
}: {
  params: Promise<{ courseId: string; sessionId: string }>;
}) {
  const { courseId, sessionId } = use(params);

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

  return (
    <SessionPlayer
      sessionId={sessionId}
      exitHref={`/student/courses/${courseId}/mastery-path/today`}
      topChrome={<V2StepIndicator sessionId={sessionId} />}
      onReflectionSubmitted={onReflectionSubmitted}
    />
  );
}
