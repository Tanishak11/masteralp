"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  anonymousLabelFor,
  type PeerOrchestratorEvent,
  type TeachBackScoresByUser,
  type TranscriptMessage,
} from "@/lib/types/peer";
import type {
  PeerSessionKind,
  PeerSessionStatus,
} from "@/generated/prisma/enums";

interface Props {
  sessionId: string;
  kind: PeerSessionKind;
  initialStatus: PeerSessionStatus;
  meId: string;
  initialParticipantIds: string[];
  initialTranscript: TranscriptMessage[];
}

/**
 * Phase 19 — chat-style UI for a peer session.
 *
 * Subscribes to SSE for live messages + status changes. Sends new
 * messages via POST. Shows the lobby state when status=WAITING and
 * the score panel when status=ENDED_OK + scores arrive.
 */
export function PeerChat({
  sessionId,
  kind,
  initialStatus,
  meId,
  initialParticipantIds,
  initialTranscript,
}: Props) {
  const [status, setStatus] = useState<PeerSessionStatus>(initialStatus);
  const [participantIds, setParticipantIds] = useState<string[]>(
    initialParticipantIds,
  );
  const [transcript, setTranscript] = useState<TranscriptMessage[]>(initialTranscript);
  const [scores, setScores] = useState<TeachBackScoresByUser | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // SSE subscription.
  useEffect(() => {
    const es = new EventSource(
      `/api/student/peer/sessions/${sessionId}/stream`,
    );
    es.onmessage = (e) => {
      try {
        const event = JSON.parse(e.data) as PeerOrchestratorEvent;
        if (event.type === "message") {
          setTranscript((prev) => [...prev, event.message]);
        } else if (event.type === "peer_joined") {
          setStatus("ACTIVE");
          setParticipantIds(event.participantIds);
        } else if (event.type === "peer_left") {
          // V1: stays ACTIVE; visible via the "peer left" indicator.
        } else if (event.type === "ended") {
          setStatus(event.status);
        } else if (event.type === "graded") {
          setScores(event.scoresByParticipantId);
        }
      } catch {
        /* ignore non-JSON heartbeats */
      }
    };
    es.onerror = () => {
      // Browser auto-reconnects; suppress noise.
    };
    return () => es.close();
  }, [sessionId]);

  // Auto-scroll on new message.
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [transcript.length]);

  const send = useCallback(async () => {
    if (!draft.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/student/peer/sessions/${sessionId}/message`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: draft.trim() }),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [draft, sessionId, busy]);

  const end = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fetch(`/api/student/peer/sessions/${sessionId}/end`, {
        method: "POST",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, [sessionId, busy]);

  if (status === "WAITING") {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/20 p-12 text-center space-y-3">
        <p className="text-sm font-semibold">Waiting for a partner…</p>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          We&rsquo;ll pair you with the next student in this course who joins.
          Stay on this page; we&rsquo;ll let you know.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div
        ref={scrollRef}
        className="rounded-xl border border-border bg-card h-[60vh] overflow-y-auto p-4 space-y-2"
      >
        {transcript.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center pt-12">
            Say hi to start.
          </p>
        ) : (
          transcript.map((m, i) => {
            const me = m.authorId === meId;
            const speaker =
              kind === "SYNTHETIC"
                ? me
                  ? "You"
                  : "Synthetic peer"
                : anonymousLabelFor(participantIds, m.authorId);
            return (
              <div
                key={i}
                className={`flex ${me ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[75%] rounded-xl px-3 py-2 ${
                    me
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground"
                  }`}
                >
                  <p className="text-[10px] uppercase tracking-wide opacity-70 mb-0.5">
                    {speaker}
                  </p>
                  <p className="text-sm whitespace-pre-wrap">{m.text}</p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {scores ? (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-4 space-y-2">
          <p className="text-sm font-semibold">Teach-back scores</p>
          {Object.entries(scores).map(([userId, score]) => (
            <div key={userId} className="text-xs space-y-1">
              <p className="font-medium">
                {userId === meId
                  ? "You"
                  : anonymousLabelFor(participantIds, userId)}
                :{" "}
                <span className="tabular-nums">
                  {(score.score * 100).toFixed(0)}%
                </span>
              </p>
              <ul className="text-muted-foreground ml-4 list-disc">
                {score.criteria.map((c) => (
                  <li key={c.name}>
                    {c.name}: {(c.score * 100).toFixed(0)}%
                    {c.note ? ` — ${c.note}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      {status === "ACTIVE" ? (
        <div className="flex gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            disabled={busy}
            rows={2}
            placeholder="Teach back what you understand…"
            className="flex-1 px-3 py-2 text-sm border border-border rounded-md bg-background resize-none"
          />
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={send}
              disabled={busy || !draft.trim()}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              Send
            </button>
            <button
              type="button"
              onClick={end}
              disabled={busy}
              className="px-4 py-2 text-xs font-medium rounded-md border border-border hover:bg-muted/40 disabled:opacity-50"
            >
              End
            </button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Session ended. {scores ? "" : "Waiting for grading…"}
        </p>
      )}
    </div>
  );
}
