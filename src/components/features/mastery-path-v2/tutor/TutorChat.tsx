"use client";

import { useRef, useState } from "react";
import { Send, Wrench, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

type Turn = { role: "user" | "assistant"; content: string; guardrailReason?: string };

interface Props {
  mode: string;
  agentLabel: string;
}

const TOOL_LABELS: Record<string, string> = {
  retrieve_material: "Reading your course materials…",
  get_mastery_snapshot: "Checking where you stand…",
  get_concept_graph: "Mapping prerequisites…",
  memory_read: "Recalling what I know about you…",
  memory_write: "Remembering this for next time…",
};

export function TutorChat({ mode, agentLabel }: Props) {
  const [history, setHistory] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState<{ text: string; activeTool: string | null; guardrailReason: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const streamingGuardrailRef = useRef<string | null>(null);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const q = input.trim();
    if (!q || streaming) return;

    const newHistory: Turn[] = [...history, { role: "user", content: q }];
    setHistory(newHistory);
    setInput("");
    setStreaming({ text: "", activeTool: null, guardrailReason: null });
    setError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(`/api/mastery-path-v2/tutor/${mode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q, history }),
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

      // Parse SSE frames: "event: X\ndata: Y\n\n"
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
          let parsed: { kind: string; delta?: string; name?: string; message?: string; reason?: string };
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
            }));
          } else if (parsed.kind === "tool_start" && parsed.name) {
            setStreaming((s) => ({
              text: assembledText,
              activeTool: parsed.name!,
              guardrailReason: s?.guardrailReason ?? null,
            }));
          } else if (parsed.kind === "tool_end") {
            setStreaming((s) => ({
              text: assembledText,
              activeTool: null,
              guardrailReason: s?.guardrailReason ?? null,
            }));
          } else if (parsed.kind === "guardrail" && parsed.reason) {
            streamingGuardrailRef.current = parsed.reason;
            setStreaming((s) => ({
              text: assembledText,
              activeTool: null,
              guardrailReason: parsed.reason!,
            }));
          } else if (parsed.kind === "error" && parsed.message) {
            setError(parsed.message);
          }
        }
      }

      if (assembledText) {
        const finalGuardrail = streamingGuardrailRef.current;
        setHistory((h) => [
          ...h,
          { role: "assistant", content: assembledText, guardrailReason: finalGuardrail ?? undefined },
        ]);
        streamingGuardrailRef.current = null;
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
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {history.length === 0 && !streaming && (
          <div className="rounded-xl bg-muted/40 p-4 text-sm text-muted-foreground">
            Ask {agentLabel} anything about your course. Atlas pulls from your uploaded materials so answers stay grounded.
          </div>
        )}

        {history.map((t, i) => (
          <Bubble key={i} role={t.role}>
            {t.guardrailReason && (
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                <ShieldAlert className="h-3 w-3" />
                Guardrail: {t.guardrailReason}
              </div>
            )}
            {t.content}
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
