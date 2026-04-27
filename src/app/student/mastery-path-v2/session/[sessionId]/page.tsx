"use client";

import { use, useCallback } from "react";
import { SessionPlayer } from "@/components/features/session/SessionPlayer";
import { V2StepIndicator } from "@/components/features/mastery-path-v2/session/V2StepIndicator";
import type { ReflectionData } from "@/lib/types/session";

export default function V2SessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = use(params);

  const onReflectionSubmitted = useCallback(
    async (data: ReflectionData) => {
      await fetch("/api/mastery-path-v2/reflect", {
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
      exitHref="/student/mastery-path-v2/today"
      topChrome={<V2StepIndicator sessionId={sessionId} />}
      onReflectionSubmitted={onReflectionSubmitted}
    />
  );
}
