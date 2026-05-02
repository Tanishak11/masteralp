"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  AnswerFeedback,
  SessionStateV3,
} from "@/lib/types/session";
import type { SessionMood } from "@/lib/types/path";

/**
 * use-session-v3 — Phase 10e.6.
 *
 * TanStack Query hook for the v3 (block-driven) session backend.
 * Mirrors the legacy `use-session.ts` shape but talks to
 * `/api/mastery-path/session/v3/*` endpoints. Consumed by
 * `SessionStageOrchestrator`.
 *
 * Mutations:
 *   - answerQuestion → POST /v3/[id]/answer
 *   - advanceBlock   → POST /v3/[id]/advance-block
 *   - submitIntroBeats → POST /v3/[id]/intro-beats (mood/recall/goal)
 *
 * Note: retry / worked-example / hint mutations stay on the legacy
 * `use-session` hook because their endpoints are version-agnostic
 * (they target `/api/mastery-path/session/[id]/*`).
 */
export function useSessionV3(sessionId: string) {
  const queryClient = useQueryClient();
  const queryKey = ["mastery-path-session-v3", sessionId];

  const query = useQuery<SessionStateV3>({
    queryKey,
    queryFn: async () => {
      const res = await fetch(`/api/mastery-path/session/v3/${sessionId}`);
      if (!res.ok) throw new Error(`Failed to load session (${res.status})`);
      return res.json();
    },
    staleTime: Infinity,
    enabled: !!sessionId,
  });

  const answerMutation = useMutation<
    { feedback: AnswerFeedback; state: SessionStateV3 },
    Error,
    {
      questionId: string;
      selectedIndex?: number;
      text?: string;
      confidence: number;
      timeMs: number;
    }
  >({
    mutationFn: async (body) => {
      const res = await fetch(
        `/api/mastery-path/session/v3/${sessionId}/answer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!res.ok) throw new Error("Failed to submit answer");
      return res.json();
    },
    onSuccess: ({ state }) => {
      queryClient.setQueryData<SessionStateV3>(queryKey, state);
    },
  });

  const advanceBlockMutation = useMutation<SessionStateV3, Error, void>({
    mutationFn: async () => {
      const res = await fetch(
        `/api/mastery-path/session/v3/${sessionId}/advance-block`,
        {
          method: "POST",
        },
      );
      if (!res.ok) throw new Error("Failed to advance block");
      return res.json();
    },
    onSuccess: (state) => {
      queryClient.setQueryData<SessionStateV3>(queryKey, state);
    },
  });

  const submitIntroBeatsMutation = useMutation<
    SessionStateV3,
    Error,
    { mood?: SessionMood; warmupRetrievalText?: string; goalPreviewText?: string }
  >({
    mutationFn: async (body) => {
      const res = await fetch(
        `/api/mastery-path/session/v3/${sessionId}/intro-beats`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!res.ok) throw new Error("Failed to save intro beats");
      return res.json();
    },
    onSuccess: (state) => {
      queryClient.setQueryData<SessionStateV3>(queryKey, state);
    },
  });

  return {
    ...query,
    answerQuestion: answerMutation,
    advanceBlock: advanceBlockMutation,
    submitIntroBeats: submitIntroBeatsMutation,
  };
}
