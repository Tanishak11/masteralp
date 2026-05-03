"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  AnswerFeedback,
  SessionStateV3,
} from "@/lib/types/session";
import type { SessionMood } from "@/lib/types/path";

/**
 * Structured error response from the v3 API. Matches the shape that
 * /v3/start and /v3/[sessionId] return in their error branches.
 */
export class SessionApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "SessionApiError";
    this.status = status;
    this.code = code;
  }
}

async function parseSessionError(res: Response, fallbackMessage: string): Promise<never> {
  let code = "UNKNOWN";
  let message = fallbackMessage;
  try {
    const body = (await res.json()) as { error?: { code?: string; message?: string } };
    if (body?.error?.code) code = body.error.code;
    if (body?.error?.message) message = body.error.message;
  } catch {
    // body wasn't JSON — keep the fallback message
  }
  throw new SessionApiError(res.status, code, message);
}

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
 * Errors throw `SessionApiError` so the orchestrator can pick a copy
 * variant by `code` (e.g., SESSION_GENERATION_FAILED → "tap to retry").
 *
 * Note: retry / worked-example / hint mutations stay on the legacy
 * `use-session` hook because their endpoints are version-agnostic
 * (they target `/api/mastery-path/session/[id]/*`).
 */
export function useSessionV3(sessionId: string) {
  const queryClient = useQueryClient();
  const queryKey = ["mastery-path-session-v3", sessionId];

  const query = useQuery<SessionStateV3, SessionApiError>({
    queryKey,
    queryFn: async () => {
      const res = await fetch(`/api/mastery-path/session/v3/${sessionId}`);
      if (!res.ok) {
        await parseSessionError(res, `Failed to load session (${res.status})`);
      }
      return res.json();
    },
    staleTime: Infinity,
    enabled: !!sessionId,
    // Don't auto-retry generation failures — surface them so the UI
    // can show a calm retry card. The hook caller drives retry via
    // `refetch()` from the button.
    retry: false,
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
