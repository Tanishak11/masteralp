"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  SessionState,
  SessionQuestionPublic,
  AnswerFeedback,
  SessionResult,
  ExplainResponse,
  SessionPhase,
  ReflectionData,
  DirectorIntervention,
} from "@/lib/types/session";
import type { AnalysisSection, HintLevel, HintProgressionState } from "@/lib/types/path";

// Extended cache shape — adds a staging area for the next question so
// feedback stays visible on the CURRENT question. The page component
// calls `promoteNextQuestion()` when the user clicks "Next Question".
//
// Phase 2: also carries the Director's most recent intervention so the
// SessionPlayer can render the streamed reasoning ribbon. Persists
// across renders until the next mutation (or session navigation).
export interface SessionCacheState extends SessionState {
  _pendingNext?: {
    question?: SessionQuestionPublic;
    phase: SessionPhase;
  };
  _directorIntervention?: DirectorIntervention | null;
}

export function useSession(sessionId: string) {
  const queryClient = useQueryClient();
  const queryKey = ["study-session", sessionId];

  const query = useQuery<SessionCacheState>({
    queryKey,
    queryFn: async () => {
      const res = await fetch(`/api/student/sessions/${sessionId}`);
      if (!res.ok) throw new Error("Failed to load session");
      return res.json();
    },
    staleTime: Infinity, // Only changes via mutations
    enabled: !!sessionId,
  });

  // Promote the staged next-question into currentQuestion. Called by the
  // page component when the user clicks "Next Question" (AFTER they've
  // reviewed feedback on the current question).
  const promoteNextQuestion = () => {
    queryClient.setQueryData<SessionCacheState>(queryKey, (old) => {
      if (!old?._pendingNext) return old;
      return {
        ...old,
        currentPhase: old._pendingNext.phase,
        currentQuestion: old._pendingNext.question,
        _pendingNext: undefined,
      };
    });
  };

  const answerMutation = useMutation<
    AnswerFeedback,
    Error,
    {
      questionId: string;
      selectedIndex?: number;
      text?: string;
      /// Phase 18 — extended-type discriminated answer. The server-side
      /// route validates against ExtendedAnswerSchema; the client just
      /// forwards the JSON shape.
      extendedAnswer?: import("@/lib/types/sandbox").ExtendedAnswer;
      confidence: number;
      timeMs: number;
    }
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
      // Stage the next question in _pendingNext instead of immediately
      // overwriting currentQuestion. This keeps the answered question
      // visible while the feedback card is showing. The page component
      // calls promoteNextQuestion() when the user clicks "Next".
      queryClient.setQueryData<SessionCacheState>(queryKey, (old) => {
        if (!old) return old;
        return {
          ...old,
          progress: feedback.progress,
          _pendingNext: {
            question: feedback.nextQuestion,
            phase: feedback.nextPhase,
          },
          _directorIntervention: feedback.directorIntervention ?? null,
        };
      });

      // If there's no nextQuestion (server needs to generate for next phase),
      // fall back to invalidation so the query refetches — but only after
      // the user advances (handled in promoteNextQuestion).
      // For COMPLETE phase, no next question is expected.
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

  // Phase 10e — attempt-strategy mutations powering AnalysisCard's
  // "Try again" / "Show me how" / "Need a hint?" flows. All target
  // /api/mastery-path/session/[sessionId]/* routes (path-100x namespace,
  // not the legacy /api/student/sessions/* paths).
  const retryQuestionMutation = useMutation<
    { ok: true; sessionId: string },
    Error,
    { sessionQuestionId: string }
  >({
    mutationFn: async (body) => {
      const res = await fetch(
        `/api/mastery-path/session/${sessionId}/retry`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!res.ok) throw new Error("Failed to retry question");
      return res.json();
    },
    onSuccess: () => {
      // Re-pull session state so the cleared question shows as
      // unanswered again.
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const requestWorkedExampleMutation = useMutation<
    { workedExample: AnalysisSection; cached: boolean },
    Error,
    { sessionQuestionId: string }
  >({
    mutationFn: async (body) => {
      const res = await fetch(
        `/api/mastery-path/session/${sessionId}/worked-example`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!res.ok) throw new Error("Failed to fetch worked example");
      return res.json();
    },
  });

  const requestHintMutation = useMutation<
    {
      hint: { level: HintLevel; textMarkdown: string };
      hintsUsed: number;
      hints: HintProgressionState["hints"];
      cached: boolean;
    },
    Error,
    { sessionQuestionId: string; level: 1 | 2 | 3 }
  >({
    mutationFn: async (body) => {
      const res = await fetch(
        `/api/mastery-path/session/${sessionId}/hint`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!res.ok) throw new Error("Failed to fetch hint");
      return res.json();
    },
  });

  const reflectionMutation = useMutation<SessionState, Error, ReflectionData>({
    mutationFn: async (body) => {
      const res = await fetch(`/api/student/sessions/${sessionId}/reflect`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Failed to submit reflection");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  return {
    ...query,
    answerQuestion: answerMutation,
    advanceFromLearn: advanceFromLearnMutation,
    explain: explainMutation,
    completeSession: completeMutation,
    submitReflection: reflectionMutation,
    promoteNextQuestion,
    // Phase 10e
    retryQuestion: retryQuestionMutation,
    requestWorkedExample: requestWorkedExampleMutation,
    requestHint: requestHintMutation,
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
