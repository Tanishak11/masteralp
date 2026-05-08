"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Wrench, ShieldAlert, Trash2, BookOpen, ThumbsUp, ThumbsDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ProvenanceChip,
  isProvenanceLevel,
  type ProvenanceLevel,
} from "./ProvenanceChip";
import { ArtifactCard, type ChatArtifact } from "./ArtifactCard";

type Citation = {
  chunkId: string;
  materialTitle: string;
  sectionTitle: string | null;
  pageNumber: number | null;
};

type Turn = {
  /// Set on hydrated turns (loaded from /api/mastery-path/tutor/[mode]).
  /// Streaming turns get their id assigned only after the page reload
  /// that re-hydrates the thread, so ratings are gated on `id` being set.
  id?: string;
  role: "user" | "assistant";
  content: string;
  guardrailReason?: string;
  citations?: Citation[];
  provenanceLevel?: ProvenanceLevel;
  /// Master mode only — set when the assistant turn produced a study
  /// guide / quiz via a tool call. Renders as an embedded ArtifactCard.
  artifact?: ChatArtifact;
};

interface Props {
  mode: string;
  agentLabel: string;
  courseId: string;
}

const TOOL_LABELS: Record<string, string> = {
  retrieve_material: "Reading your course materials…",
  get_mastery_snapshot: "Checking where you stand…",
  get_knowledge_state: "Looking at your knowledge state…",
  get_concept_graph: "Mapping prerequisites…",
  memory_read: "Recalling what I know about you…",
  memory_write: "Remembering this for next time…",
  create_study_guide: "Building you a study guide…",
  create_quiz: "Generating a quick quiz…",
  get_upcoming_work: "Checking what's due…",
  get_recent_assessment_attempts: "Reviewing your recent attempts…",
  get_recent_struggles: "Looking at where you've been stuck…",
};

function parseArtifactFromContent(value: unknown): ChatArtifact | undefined {
  if (!value || typeof value !== "object") return undefined;
  const a = value as Record<string, unknown>;
  if (typeof a.title !== "string" || typeof a.preview !== "string") return undefined;
  if (typeof a.id !== "string") return undefined;
  // We trust the persisted payload shape — the orchestrator stored the
  // full Guide / Quiz JSON when it created the message. If the shape has
  // since drifted, the embedded view will surface the error itself.
  // Branch on `kind` so each arm of the discriminated union narrows.
  if (a.kind === "guide") {
    return {
      kind: "guide",
      id: a.id,
      title: a.title,
      preview: a.preview,
      payload: a.payload as Extract<ChatArtifact, { kind: "guide" }>["payload"],
    };
  }
  if (a.kind === "quiz") {
    return {
      kind: "quiz",
      id: a.id,
      title: a.title,
      preview: a.preview,
      payload: a.payload as Extract<ChatArtifact, { kind: "quiz" }>["payload"],
    };
  }
  return undefined;
}

export function TutorChat({ mode, agentLabel, courseId }: Props) {
  const [history, setHistory] = useState<Turn[]>([]);
  const [hydrating, setHydrating] = useState(true);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState<{
    text: string;
    activeTool: string | null;
    guardrailReason: string | null;
    citations: Citation[];
    provenanceLevel: ProvenanceLevel | null;
    artifact: ChatArtifact | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const streamingGuardrailRef = useRef<string | null>(null);
  const streamingCitationsRef = useRef<Map<string, Citation>>(new Map());
  const streamingProvenanceRef = useRef<ProvenanceLevel | null>(null);
  const streamingArtifactRef = useRef<ChatArtifact | null>(null);

  // Phase 23 (Pillar 5) P-read/3 — one-shot seed handoff from another
  // surface (currently the Read-Along "I'm confused" button). The
  // setter writes to `tutor-seed:<courseId>` and we consume + clear
  // here so a refresh doesn't re-trigger the prefill. Runs after
  // hydration so we don't fight the persisted thread restore.
  useEffect(() => {
    if (hydrating) return;
    if (typeof window === "undefined") return;
    const key = `tutor-seed:${courseId}`;
    const seed = window.sessionStorage.getItem(key);
    if (seed && !input) {
      setInput(seed);
      window.sessionStorage.removeItem(key);
    }
    // Intentionally exclude `input` from deps: we only want to seed
    // ONCE post-hydration, not every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrating, courseId]);

  // Hydrate persisted thread on mount so refresh / coming back later picks
  // up where the student left off, scoped per (course, mode).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/mastery-path/tutor/${mode}?courseId=${encodeURIComponent(courseId)}`,
        );
        if (!res.ok) {
          if (!cancelled) setHydrating(false);
          return;
        }
        const data = (await res.json()) as {
          messages: Array<{ id: string; role: string; content: unknown }>;
        };
        if (cancelled) return;
        const turns: Turn[] = data.messages
          .map((m): Turn | null => {
            const c = (m.content ?? {}) as {
              text?: string;
              citations?: Citation[];
              guardrailReason?: string;
              provenanceLevel?: number;
              artifact?: unknown;
            };
            if (m.role !== "user" && m.role !== "assistant") return null;
            // Allow assistant turns to be artifact-only (no text body) —
            // the master agent may emit a study guide / quiz with just a
            // one-sentence wrapper that we still want to render. Drop a
            // turn only if BOTH text and artifact are absent.
            const hasText = typeof c.text === "string" && c.text.length > 0;
            const artifact = parseArtifactFromContent(c.artifact);
            if (!hasText && !artifact) return null;
            const turn: Turn = {
              id: m.id,
              role: m.role,
              content: hasText ? (c.text as string) : "",
            };
            if (typeof c.guardrailReason === "string") {
              turn.guardrailReason = c.guardrailReason;
            }
            if (Array.isArray(c.citations)) {
              turn.citations = c.citations;
            }
            if (isProvenanceLevel(c.provenanceLevel)) {
              turn.provenanceLevel = c.provenanceLevel;
            }
            if (artifact) {
              turn.artifact = artifact;
            }
            return turn;
          })
          .filter((t): t is Turn => t !== null);
        setHistory(turns);
      } catch {
        // best-effort hydration — fall through to empty thread
      } finally {
        if (!cancelled) setHydrating(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, courseId]);

  async function clearThread() {
    if (clearing || streaming) return;
    if (history.length === 0) return;
    if (!confirm("Clear this tutor thread? You'll lose the conversation history for this mode.")) return;
    setClearing(true);
    try {
      await fetch(
        `/api/mastery-path/tutor/${mode}?courseId=${encodeURIComponent(courseId)}`,
        { method: "DELETE" },
      );
      setHistory([]);
      setError(null);
    } finally {
      setClearing(false);
    }
  }

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const q = input.trim();
    if (!q || streaming) return;

    const newHistory: Turn[] = [...history, { role: "user", content: q }];
    setHistory(newHistory);
    setInput("");
    setStreaming({
      text: "",
      activeTool: null,
      guardrailReason: null,
      citations: [],
      provenanceLevel: null,
      artifact: null,
    });
    setError(null);
    streamingCitationsRef.current = new Map();
    streamingProvenanceRef.current = null;
    streamingArtifactRef.current = null;

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(`/api/mastery-path/tutor/${mode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          question: q,
          history: history.map((h) => ({ role: h.role, content: h.content })),
        }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let assembledText = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const frames = buf.split("\n\n");
        buf = frames.pop() ?? "";
        for (const frame of frames) {
          const lines = frame.split("\n");
          let event = "";
          let data = "";
          for (const line of lines) {
            if (line.startsWith("event: ")) event = line.slice(7);
            else if (line.startsWith("data: ")) data = line.slice(6);
          }
          if (!event || !data) continue;
          let parsed: {
            kind: string;
            delta?: string;
            name?: string;
            message?: string;
            reason?: string;
            sources?: Citation[];
            level?: number;
            artifact?: ChatArtifact;
          };
          try {
            parsed = JSON.parse(data);
          } catch {
            continue;
          }
          if (parsed.kind === "text" && parsed.delta) {
            assembledText += parsed.delta;
            setStreaming((s) => ({
              text: assembledText,
              activeTool: null,
              guardrailReason: s?.guardrailReason ?? null,
              citations: Array.from(streamingCitationsRef.current.values()),
              provenanceLevel: s?.provenanceLevel ?? null,
              artifact: streamingArtifactRef.current,
            }));
          } else if (parsed.kind === "tool_start" && parsed.name) {
            setStreaming((s) => ({
              text: assembledText,
              activeTool: parsed.name!,
              guardrailReason: s?.guardrailReason ?? null,
              citations: Array.from(streamingCitationsRef.current.values()),
              provenanceLevel: s?.provenanceLevel ?? null,
              artifact: streamingArtifactRef.current,
            }));
          } else if (parsed.kind === "tool_end") {
            setStreaming((s) => ({
              text: assembledText,
              activeTool: null,
              guardrailReason: s?.guardrailReason ?? null,
              citations: Array.from(streamingCitationsRef.current.values()),
              provenanceLevel: s?.provenanceLevel ?? null,
              artifact: streamingArtifactRef.current,
            }));
          } else if (parsed.kind === "artifact" && parsed.artifact) {
            streamingArtifactRef.current = parsed.artifact;
            setStreaming((s) => ({
              text: assembledText,
              activeTool: s?.activeTool ?? null,
              guardrailReason: s?.guardrailReason ?? null,
              citations: Array.from(streamingCitationsRef.current.values()),
              provenanceLevel: s?.provenanceLevel ?? null,
              artifact: streamingArtifactRef.current,
            }));
          } else if (parsed.kind === "citations" && Array.isArray(parsed.sources)) {
            for (const c of parsed.sources) streamingCitationsRef.current.set(c.chunkId, c);
            setStreaming((s) => ({
              text: assembledText,
              activeTool: s?.activeTool ?? null,
              guardrailReason: s?.guardrailReason ?? null,
              citations: Array.from(streamingCitationsRef.current.values()),
              provenanceLevel: s?.provenanceLevel ?? null,
              artifact: streamingArtifactRef.current,
            }));
          } else if (parsed.kind === "guardrail" && parsed.reason) {
            streamingGuardrailRef.current = parsed.reason;
            setStreaming((s) => ({
              text: assembledText,
              activeTool: null,
              guardrailReason: parsed.reason!,
              citations: Array.from(streamingCitationsRef.current.values()),
              provenanceLevel: s?.provenanceLevel ?? null,
              artifact: streamingArtifactRef.current,
            }));
          } else if (parsed.kind === "provenance" && isProvenanceLevel(parsed.level)) {
            streamingProvenanceRef.current = parsed.level;
            setStreaming((s) => ({
              text: assembledText,
              activeTool: s?.activeTool ?? null,
              guardrailReason: s?.guardrailReason ?? null,
              citations: Array.from(streamingCitationsRef.current.values()),
              provenanceLevel: parsed.level as ProvenanceLevel,
              artifact: streamingArtifactRef.current,
            }));
          } else if (parsed.kind === "error" && parsed.message) {
            setError(parsed.message);
          }
        }
      }

      if (assembledText || streamingArtifactRef.current) {
        const finalGuardrail = streamingGuardrailRef.current;
        const finalProvenance = streamingProvenanceRef.current;
        const finalArtifact = streamingArtifactRef.current;
        setHistory((h) => [
          ...h,
          {
            role: "assistant",
            content: assembledText,
            guardrailReason: finalGuardrail ?? undefined,
            citations: Array.from(streamingCitationsRef.current.values()),
            provenanceLevel: finalProvenance ?? undefined,
            artifact: finalArtifact ?? undefined,
          },
        ]);
        streamingGuardrailRef.current = null;
        streamingCitationsRef.current = new Map();
        streamingProvenanceRef.current = null;
        streamingArtifactRef.current = null;
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setStreaming(null);
      abortRef.current = null;
    }
  }

  return (
    <div className="flex h-[calc(100vh-220px)] flex-col rounded-2xl border bg-card shadow-sm">
      <div className="flex items-center justify-between border-b px-4 py-2">
        <span className="text-xs uppercase tracking-wide text-muted-foreground">
          {agentLabel}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={clearing || !!streaming || history.length === 0}
          onClick={clearThread}
          className="h-7 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <Trash2 className="h-3 w-3" />
          Clear thread
        </Button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {hydrating && history.length === 0 && (
          <div className="rounded-xl bg-muted/30 p-4 text-xs text-muted-foreground">
            Loading your previous conversation…
          </div>
        )}

        {!hydrating && history.length === 0 && !streaming && (
          <div className="rounded-xl bg-muted/40 p-4 text-sm text-muted-foreground">
            Ask {agentLabel} anything about your course. Atlas pulls from your uploaded materials so answers stay grounded.
          </div>
        )}

        {history.map((t, i) => (
          <Bubble key={t.id ?? i} role={t.role}>
            {t.guardrailReason && (
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                <ShieldAlert className="h-3 w-3" />
                Guardrail: {t.guardrailReason}
              </div>
            )}
            {t.content}
            {t.role === "assistant" && t.artifact ? (
              <ArtifactCard artifact={t.artifact} courseId={courseId} />
            ) : null}
            {t.role === "assistant" && (t.provenanceLevel || (t.citations && t.citations.length > 0) || t.id) && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/40 pt-2">
                {t.provenanceLevel && <ProvenanceChip level={t.provenanceLevel} />}
                {t.citations && t.citations.length > 0 && (
                  <CitationPills citations={t.citations} inline />
                )}
                {t.id && <RatingPill messageId={t.id} />}
              </div>
            )}
          </Bubble>
        ))}

        {streaming && (
          <Bubble role="assistant">
            {streaming.activeTool && (
              <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
                <Wrench className="h-3 w-3 animate-pulse" />
                {TOOL_LABELS[streaming.activeTool] ?? `Running ${streaming.activeTool}…`}
              </div>
            )}
            {streaming.guardrailReason && (
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                <ShieldAlert className="h-3 w-3" />
                Guardrail: {streaming.guardrailReason}
              </div>
            )}
            {streaming.text || (
              <span className="inline-flex gap-1 text-muted-foreground">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current [animation-delay:120ms]" />
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current [animation-delay:240ms]" />
              </span>
            )}
            {streaming.artifact ? (
              <ArtifactCard artifact={streaming.artifact} courseId={courseId} />
            ) : null}
            {(streaming.provenanceLevel || streaming.citations.length > 0) && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/40 pt-2">
                {streaming.provenanceLevel && (
                  <ProvenanceChip level={streaming.provenanceLevel} />
                )}
                {streaming.citations.length > 0 && (
                  <CitationPills citations={streaming.citations} inline />
                )}
              </div>
            )}
          </Bubble>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {error}
          </div>
        )}
      </div>

      <form onSubmit={send} className="flex gap-2 border-t p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Ask ${agentLabel}…`}
          disabled={!!streaming}
          className="flex-1 rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <Button type="submit" disabled={!input.trim() || !!streaming} size="icon">
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}

function CitationPills({
  citations,
  inline,
}: {
  citations: Citation[];
  inline?: boolean;
}) {
  if (citations.length === 0) return null;
  const wrapperClass = inline
    ? "flex flex-wrap gap-1.5"
    : "mt-3 flex flex-wrap gap-1.5 border-t border-border/40 pt-2";
  return (
    <div className={wrapperClass}>
      {citations.map((c, i) => (
        <span
          key={c.chunkId}
          title={c.sectionTitle ? `${c.materialTitle} — ${c.sectionTitle}` : c.materialTitle}
          className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
        >
          <BookOpen className="h-2.5 w-2.5" />
          <span className="tabular-nums">[{i + 1}]</span>
          <span className="max-w-[160px] truncate">{c.materialTitle}</span>
          {c.pageNumber !== null && <span className="opacity-60">p.{c.pageNumber}</span>}
        </span>
      ))}
    </div>
  );
}

function Bubble({ role, children }: { role: "user" | "assistant"; children: React.ReactNode }) {
  return (
    <div className={`flex ${role === "user" ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
          role === "user"
            ? "bg-foreground text-background"
            : "border bg-background"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function RatingPill({ messageId }: { messageId: string }) {
  const [vote, setVote] = useState<"up" | "down" | null>(null);
  const [busy, setBusy] = useState(false);

  async function rate(isHelpful: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/mastery-path/tutor/rating", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messageId, isHelpful }),
      });
      if (res.ok) {
        setVote(isHelpful ? "up" : "down");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="ml-auto inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => rate(true)}
        disabled={busy}
        title="Helpful"
        aria-label="Mark this answer helpful"
        className={[
          "inline-flex h-6 w-6 items-center justify-center rounded-full transition",
          vote === "up"
            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
            : "text-muted-foreground hover:bg-muted",
        ].join(" ")}
      >
        <ThumbsUp className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={() => rate(false)}
        disabled={busy}
        title="Not helpful"
        aria-label="Mark this answer not helpful"
        className={[
          "inline-flex h-6 w-6 items-center justify-center rounded-full transition",
          vote === "down"
            ? "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
            : "text-muted-foreground hover:bg-muted",
        ].join(" ")}
      >
        <ThumbsDown className="h-3 w-3" />
      </button>
    </span>
  );
}
