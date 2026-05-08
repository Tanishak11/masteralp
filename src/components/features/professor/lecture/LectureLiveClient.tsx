"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { PulseMeter } from "./PulseMeter";
import { WhisperCardSlot } from "./WhisperCardSlot";
import { TranscriptTicker } from "./TranscriptTicker";
import { StartEndBar } from "./StartEndBar";
import type {
  LectureSseEvent,
  PulseSummary,
  TranscriptChunkPublic,
  WhisperCardPublic,
} from "@/lib/types/lecture";

/**
 * Phase 14 — the live podium screen. One client component owns the
 * SSE subscription + UI state. Idle until the prof clicks Start; once
 * the SSE connects, chunks/whispers/pulses flow into local state.
 */
export function LectureLiveClient({
  courseId,
  initialSessionId,
  initialEnded,
}: {
  courseId: string;
  initialSessionId: string | null;
  initialEnded: boolean;
}) {
  const [sessionId, setSessionId] = useState<string | null>(
    initialSessionId && !initialEnded ? initialSessionId : null,
  );
  const [state, setState] = useState<"idle" | "live" | "ending">(
    initialSessionId && !initialEnded ? "live" : "idle",
  );
  const [chunks, setChunks] = useState<TranscriptChunkPublic[]>([]);
  const [pulse, setPulse] = useState<PulseSummary | null>(null);
  const [whisper, setWhisper] = useState<WhisperCardPublic | null>(null);
  const [topic, setTopic] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 2026-05 audit: hoist applyEvent above the useEffect so the SSE
  // onmessage handler doesn't reach into a temporal-dead-zone variable
  // (the React-19 immutability rule was rightly flagging this).
  const applyEvent = useCallback((ev: LectureSseEvent) => {
    if (ev.type === "chunk") {
      setChunks((prev) => [...prev, ev.chunk]);
    } else if (ev.type === "whisper") {
      setWhisper(ev.card);
      // Auto-dismiss after 60s if no action taken.
      if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = setTimeout(() => setWhisper(null), 60_000);
    } else if (ev.type === "pulse") {
      setPulse(ev.summary);
    } else if (ev.type === "topic") {
      setTopic(
        ev.conceptId
          ? { id: ev.conceptId, name: ev.conceptName ?? "concept" }
          : null,
      );
    } else if (ev.type === "session_ended") {
      setState("idle");
      setSessionId(null);
    }
  }, []);

  // Subscribe / unsubscribe to SSE based on sessionId.
  useEffect(() => {
    if (!sessionId) return;
    const es = new EventSource(
      `/api/professor/courses/${courseId}/lecture/${sessionId}/stream`,
    );
    eventSourceRef.current = es;
    es.onmessage = (msg) => {
      try {
        const ev = JSON.parse(msg.data) as LectureSseEvent;
        applyEvent(ev);
      } catch {
        /* ignore non-JSON heartbeats */
      }
    };
    es.onerror = () => {
      // EventSource auto-reconnects; just surface a soft notice.
      setError("Reconnecting…");
      setTimeout(() => setError(null), 3000);
    };
    return () => {
      es.close();
      if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
    };
  }, [sessionId, courseId, applyEvent]);

  const handleStart = useCallback(async () => {
    setError(null);
    const res = await fetch(`/api/professor/courses/${courseId}/lecture/start`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      setError(text || `Start failed (HTTP ${res.status})`);
      return;
    }
    const data = (await res.json()) as { sessionId: string };
    setSessionId(data.sessionId);
    setState("live");
    setChunks([]);
    setPulse(null);
    setWhisper(null);
    setTopic(null);
  }, [courseId]);

  const handleEnd = useCallback(async () => {
    if (!sessionId) return;
    setState("ending");
    const res = await fetch(
      `/api/professor/courses/${courseId}/lecture/${sessionId}/end`,
      { method: "POST" },
    );
    if (!res.ok) {
      setError("End failed.");
      setState("live");
      return;
    }
    setState("idle");
    setSessionId(null);
  }, [courseId, sessionId]);

  const handleFirePulse = useCallback(async () => {
    if (!sessionId) return;
    await fetch(
      `/api/professor/courses/${courseId}/lecture/${sessionId}/pulse/fire`,
      { method: "POST" },
    );
  }, [courseId, sessionId]);

  const handleAcceptWhisper = useCallback(
    async (cardId: string) => {
      if (!sessionId) return;
      await fetch(
        `/api/professor/courses/${courseId}/lecture/${sessionId}/whisper/${cardId}/accept`,
        { method: "POST" },
      );
      setWhisper((cur) => (cur?.id === cardId ? null : cur));
    },
    [courseId, sessionId],
  );

  const handleDismissWhisper = useCallback(
    async (cardId: string) => {
      if (!sessionId) return;
      await fetch(
        `/api/professor/courses/${courseId}/lecture/${sessionId}/whisper/${cardId}/dismiss`,
        { method: "POST" },
      );
      setWhisper((cur) => (cur?.id === cardId ? null : cur));
    },
    [courseId, sessionId],
  );

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Lecture Live</h2>
          <p className="text-xs text-muted-foreground">
            {state === "live"
              ? topic
                ? `Topic: ${topic.name}`
                : "Listening for transcript chunks…"
              : "Click Start when class begins."}
          </p>
        </div>
        <StartEndBar
          state={state}
          onStart={handleStart}
          onEnd={handleEnd}
          onFirePulse={handleFirePulse}
        />
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-50/40 dark:bg-rose-950/20 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          {state === "ending" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <PulseMeter summary={pulse} />
        <WhisperCardSlot
          card={whisper}
          onAccept={handleAcceptWhisper}
          onDismiss={handleDismissWhisper}
        />
      </div>

      <TranscriptTicker chunks={chunks} />
    </div>
  );
}
