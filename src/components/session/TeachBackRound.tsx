"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Loader2, Mic, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { transitions } from "@/lib/motion/transitions";

/**
 * TeachBackRound — Phase 11 (Path 100×).
 *
 * The "teach-back" beat between Block 1 (anchor) and Block 2 (review).
 *
 *   Quick check — explain what you just learned.
 *   In your own words, why does the chain rule work?
 *
 *   [ textarea                                          ]
 *
 *   ▸ Speak it       ◉ Recording 0:14   ⏹ Stop
 *
 *   ▸ Continue                                          ›
 *
 * The student types OR speaks a one-paragraph explanation. Optional —
 * Continue works with an empty response. P11/6 wires the voice path
 * (MediaRecorder → POST /api/mastery-path/session/voice-answer →
 * Whisper → existing teach-back grader). The audio bytes are never
 * persisted; only the transcript lives in ReflectionScore.
 */

type ScoreTriple = {
  mechanism: number;
  transfer: number;
  terminology: number;
};

type VoiceResponse = {
  transcript: string;
  scores: ScoreTriple | null;
  overallScore: number | null;
  oneLineFeedback: string;
  followUpQ: string;
  tooShort?: boolean;
  gradingFailed?: boolean;
};

type RecorderState =
  | { kind: "idle" }
  | { kind: "requesting" }
  | { kind: "recording"; startedAt: number }
  | { kind: "uploading" }
  | { kind: "scored"; result: VoiceResponse }
  | { kind: "error"; message: string };

export function TeachBackRound({
  sessionId,
  conceptName,
  onContinue,
  onSubmitTeachBack,
}: {
  /** Required when voice is enabled — the endpoint persists ReflectionScore
   *  keyed on sessionId. When omitted, the mic button is hidden. */
  sessionId?: string;
  conceptName: string;
  onContinue: () => void | Promise<void>;
  /** Persists the typed text. Optional — when omitted, only Continue
   *  fires (used in dev / standalone preview). */
  onSubmitTeachBack?: (text: string) => void | Promise<void>;
}) {
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [recorder, setRecorder] = useState<RecorderState>({ kind: "idle" });

  const trimmed = text.trim();
  const voiceEnabled =
    typeof sessionId === "string" &&
    sessionId.length > 0 &&
    typeof window !== "undefined" &&
    typeof window.MediaRecorder !== "undefined";

  async function handleContinue() {
    if (pending) return;
    setPending(true);
    try {
      // Voice path persists via the /voice-answer endpoint already; the
      // text path falls back to onSubmitTeachBack when supplied.
      if (
        recorder.kind !== "scored" &&
        trimmed.length > 0 &&
        onSubmitTeachBack
      ) {
        await onSubmitTeachBack(trimmed);
      }
      await onContinue();
    } finally {
      setPending(false);
    }
  }

  return (
    <motion.div
      {...transitions.pageBreathIn}
      className="mx-auto w-full max-w-xl space-y-6"
      data-testid="teach-back-round"
    >
      <div className="space-y-2">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          Quick check
        </p>
        <p className="text-[var(--type-h2)] font-semibold leading-tight tracking-tight text-ink">
          Explain what you just learned.
        </p>
        <p className="text-sm leading-relaxed text-ink-muted">
          In your own words, why does {conceptName} work the way it does?
          Anything you remember counts.
        </p>
      </div>

      {recorder.kind === "scored" ? (
        <ScoredCard result={recorder.result} />
      ) : (
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          placeholder="Type your explanation…"
          className={cn(
            "w-full resize-none rounded-card border border-border bg-card",
            "px-4 py-3 text-sm leading-relaxed text-ink",
            "focus:border-momentum focus:outline-none",
          )}
          disabled={pending || recorder.kind === "recording" || recorder.kind === "uploading"}
          autoFocus
        />
      )}

      <div className="flex items-center justify-between gap-4">
        {voiceEnabled && recorder.kind !== "scored" ? (
          <MicButton
            sessionId={sessionId!}
            recorder={recorder}
            setRecorder={setRecorder}
            disabled={pending}
          />
        ) : (
          <span className="text-[11px] text-ink-subtle" />
        )}

        <button
          type="button"
          onClick={handleContinue}
          disabled={
            pending ||
            recorder.kind === "recording" ||
            recorder.kind === "requesting" ||
            recorder.kind === "uploading"
          }
          className={cn(
            "inline-flex items-center gap-2 rounded-pill",
            "bg-momentum px-5 py-2.5 text-sm font-bold text-white",
            "transition-all duration-150 ease-snap hover:bg-momentum-deep",
            "shadow-[var(--depth-1)]",
            "disabled:pointer-events-none disabled:opacity-50",
          )}
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : recorder.kind === "scored" ? (
            "Continue ›"
          ) : trimmed.length > 0 ? (
            "Continue ›"
          ) : (
            "Skip ›"
          )}
        </button>
      </div>

      {recorder.kind === "error" ? (
        <p className="text-[11px] text-rose-600">{recorder.message}</p>
      ) : (
        <p className="text-[11px] text-ink-subtle">
          This is a memory check, not a grade. Anything you say or write helps
          Atlas understand how you understand.
        </p>
      )}
    </motion.div>
  );
}

// ─── Mic button + recorder state machine ─────────────────────────────────

function MicButton({
  sessionId,
  recorder,
  setRecorder,
  disabled,
}: {
  sessionId: string;
  recorder: RecorderState;
  setRecorder: (s: RecorderState) => void;
  disabled: boolean;
}) {
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const [elapsed, setElapsed] = useState(0);

  // Tick the elapsed counter while recording.
  useEffect(() => {
    if (recorder.kind !== "recording") {
      setElapsed(0);
      return;
    }
    const startedAt = recorder.startedAt;
    setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startedAt) / 1000));
    }, 250);
    return () => clearInterval(id);
  }, [recorder]);

  // Cleanup mic stream on unmount.
  useEffect(() => {
    return () => {
      stopStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  async function start() {
    if (recorder.kind !== "idle" && recorder.kind !== "error") return;
    setRecorder({ kind: "requesting" });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mr = new MediaRecorder(stream, { mimeType: pickMime() });
      mediaRecorderRef.current = mr;
      mr.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        void uploadRecording();
      };
      mr.start();
      setRecorder({ kind: "recording", startedAt: Date.now() });
    } catch (err) {
      stopStream(streamRef.current);
      streamRef.current = null;
      const msg =
        err instanceof Error
          ? err.name === "NotAllowedError"
            ? "Microphone access was blocked. Enable it in your browser to speak your teach-back."
            : err.message
          : "Could not access microphone.";
      setRecorder({ kind: "error", message: msg });
    }
  }

  function stop() {
    if (recorder.kind !== "recording") return;
    const mr = mediaRecorderRef.current;
    if (!mr) return;
    setRecorder({ kind: "uploading" });
    try {
      mr.stop();
    } catch {
      // ignore — onstop fires regardless
    }
  }

  async function uploadRecording() {
    stopStream(streamRef.current);
    streamRef.current = null;
    const chunks = chunksRef.current;
    chunksRef.current = [];
    if (chunks.length === 0) {
      setRecorder({ kind: "error", message: "No audio captured — try again." });
      return;
    }
    const mime = chunks[0]?.type || "audio/webm";
    const blob = new Blob(chunks, { type: mime });

    const fd = new FormData();
    fd.append("sessionId", sessionId);
    fd.append("audio", blob, fileNameFromMime(mime));

    try {
      const res = await fetch("/api/mastery-path/session/voice-answer", {
        method: "POST",
        body: fd,
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const msg = (errBody as { error?: string }).error ?? `HTTP ${res.status}`;
        setRecorder({ kind: "error", message: msg });
        return;
      }
      const data = (await res.json()) as VoiceResponse;
      setRecorder({ kind: "scored", result: data });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed.";
      setRecorder({ kind: "error", message: msg });
    }
  }

  if (recorder.kind === "recording") {
    const mm = Math.floor(elapsed / 60);
    const ss = (elapsed % 60).toString().padStart(2, "0");
    return (
      <button
        type="button"
        onClick={stop}
        className={cn(
          "inline-flex items-center gap-2 rounded-pill",
          "border border-rose-300/60 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700",
          "hover:bg-rose-100 transition-colors",
        )}
        title="Stop recording"
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
        </span>
        Recording {mm}:{ss}
        <Square className="ml-1 h-3.5 w-3.5" />
      </button>
    );
  }

  if (recorder.kind === "uploading" || recorder.kind === "requesting") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-pill",
          "border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink-muted",
        )}
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        {recorder.kind === "requesting" ? "Asking for mic…" : "Transcribing…"}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={start}
      disabled={disabled}
      title="Speak your teach-back. We'll transcribe and grade it."
      className={cn(
        "inline-flex items-center gap-1.5 rounded-pill",
        "border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink",
        "hover:border-momentum hover:text-momentum transition-colors",
        "disabled:opacity-50 disabled:pointer-events-none",
      )}
    >
      <Mic className="h-3.5 w-3.5" />
      Speak it
    </button>
  );
}

// ─── Scored result card ───────────────────────────────────────────────────

function ScoredCard({ result }: { result: VoiceResponse }) {
  const { transcript, scores, oneLineFeedback, tooShort, gradingFailed } = result;
  return (
    <div className="space-y-4">
      <div
        className={cn(
          "rounded-card border border-border bg-card",
          "px-4 py-3 text-sm leading-relaxed text-ink",
        )}
      >
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          What you said
        </p>
        <p className="whitespace-pre-wrap text-ink">
          {transcript || "(silence)"}
        </p>
      </div>

      {scores && !tooShort && !gradingFailed ? (
        <div className="space-y-2">
          <ScoreBar label="Mechanism" value={scores.mechanism} />
          <ScoreBar label="Transfer" value={scores.transfer} />
          <ScoreBar label="Terminology" value={scores.terminology} />
        </div>
      ) : null}

      {oneLineFeedback ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          {oneLineFeedback}
        </p>
      ) : null}
    </div>
  );
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const tone =
    value >= 0.7
      ? "bg-emerald-500"
      : value >= 0.45
        ? "bg-amber-500"
        : "bg-rose-500";
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] text-ink-muted">
        <span className="font-semibold">{label}</span>
        <span className="tabular-nums">{Math.round(pct)}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/40">
        <div
          className={cn("h-full transition-all duration-500", tone)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ─── helpers ──────────────────────────────────────────────────────────────

function pickMime(): string {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const c of candidates) {
    if (
      typeof window !== "undefined" &&
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported(c)
    ) {
      return c;
    }
  }
  return "";
}

function fileNameFromMime(mime: string): string {
  if (mime.includes("mp4")) return "speech.mp4";
  if (mime.includes("ogg")) return "speech.ogg";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "speech.mp3";
  return "speech.webm";
}

function stopStream(stream: MediaStream | null) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // ignore
    }
  }
}
