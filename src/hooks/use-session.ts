"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  SessionState,
  AnswerFeedback,
  SessionResult,
  ExplainResponse,
} from "@/lib/types/session";

export function useSession(sessionId: string) {
  const queryClient = useQueryClient();
  const queryKey = ["study-session", sessionId];

  const query = useQuery<SessionState>({
    queryKey,
    queryFn: async () => {
      const res = await fetch(`/api/student/sessions/${sessionId}`);
      if (!res.ok) throw new Error("Failed to load session");
      return res.json();
    },
    staleTime: Infinity, // Only changes via mutations
    enabled: !!sessionId,
  });

  const answerMutation = useMutation<
    AnswerFeedback,
    Error,
    { questionId: string; selectedIndex?: number; text?: string; confidence: number; timeMs: number }
  >({
    mutationFn: async (body) => {
      const res = await fetch(`/api/student/sessions/${sessionId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Failed to submit answer");
      return res.json();
    },
    onSuccess: (feedback) => {
      // Optimistically update the cache with data from the answer response
      // instead of triggering a full refetch (eliminates flash between questions)
      queryClient.setQueryData<SessionState>(queryKey, (old) => {
        if (!old) return old;
        return {
          ...old,
          currentPhase: feedback.nextPhase,
          currentQuestion: feedback.nextQuestion,
          progress: feedback.progress,
        };
      });

      // If there's no nextQuestion (server needs to generate for next phase),
      // fall back to invalidation so the query refetches
      if (!feedback.nextQuestion && feedback.nextPhase !== "COMPLETE") {
        queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  const advanceFromLearnMutation = useMutation<
    { advanced: boolean; state: SessionState },
    Error,
    void
  >({
    mutationFn: async () => {
      const res = await fetch(`/api/student/sessions/${sessionId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ advanceFromLearn: true }),
      });
      if (!res.ok) throw new Error("Failed to advance");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const explainMutation = useMutation<ExplainResponse, Error, "simpler" | "from_notes">({
    mutationFn: async (type) => {
      const res = await fetch(`/api/student/sessions/${sessionId}/explain`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      });
      if (!res.ok) throw new Error("Failed to get explanation");
      return res.json();
    },
  });

  const completeMutation = useMutation<SessionResult, Error, void>({
    mutationFn: async () => {
      const res = await fetch(`/api/student/sessions/${sessionId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error("Failed to complete session");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: ["smart-study-view"] });
    },
  });

  return {
    ...query,
    answerQuestion: answerMutation,
    advanceFromLearn: advanceFromLearnMutation,
    explain: explainMutation,
    completeSession: completeMutation,
  };
}

export function useStartSession() {
  const queryClient = useQueryClient();

  return useMutation<
    SessionState,
    Error,
    { topicName: string; courseId: string; missionId?: string }
  >({
    mutationFn: async (body) => {
      const res = await fetch("/api/student/sessions/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Failed to start session");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["smart-study-view"] });
    },
  });
}
