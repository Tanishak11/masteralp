"use client";

import { useEffect, useRef, useState } from "react";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { TutorAnswer, TutorTurn } from "@/lib/services/concept-tutor";

import { AtlasComposer } from "./AtlasComposer";
import { AtlasMessage } from "./AtlasMessage";
import { AtlasQuickActions, type QuickActionKey } from "./AtlasQuickActions";
import { AtlasThinkingLine } from "./AtlasThinkingLine";

/**
 * AtlasChat — the full chat surface for Path.
 *
 * Plan §3.2: full-page on mobile, side-sheet (40% width-ish, capped to
 * 480px) on desktop. Always escapable with Esc.
 *
 * Composition:
 *   ┌──── Sheet ──────────────────────────────────┐
 *   │ "Atlas"           (sticky header)            │
 *   │                                              │
 *   │ AtlasMessage × N  (scrollable history)       │
 *   │   [Atlas thinking line, when in flight]      │
 *   │                                              │
 *   │ AtlasQuickActions (chip row)                 │
 *   │ AtlasComposer     (input + send)             │
 *   └──────────────────────────────────────────────┘
 *
 * State:
 * - `messages`: full UI thread, including the assistant's TutorAnswer
 *   shape (so we can render citations on assistant turns).
 * - `pending`: while a request is in flight; disables composer + shows
 *   the thinking line.
 *
 * Persistence is intentionally session-local for P5 MVP — the chat
 * thread lives in component state, and history is bounded to the last
 * 6 turns when sent to the backend (matching the existing tutor route's
 * history cap). Persistent threads + "Save as note" land in P5e.
 */

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  citations?: TutorAnswer["citations"];
};

export function AtlasChat({
  open,
  onOpenChange,
  courseId,
  conceptId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
  conceptId?: string | null;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Auto-scroll to bottom when a new message arrives.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, pending]);

  async function send(prompt?: string) {
    const text = (prompt ?? draft).trim();
    if (!text || pending) return;
    setError(null);
    setDraft("");
    const nextMessages: ChatMessage[] = [
      ...messages,
      { role: "user", content: text },
    ];
    setMessages(nextMessages);
    setPending(true);

    try {
      const history: TutorTurn[] = nextMessages.slice(-7, -1).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await fetch("/api/mastery-path/atlas/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseId,
          question: text,
          conceptId: conceptId ?? undefined,
          history,
        }),
      });
      if (!res.ok) {
        const errorJson = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errorJson.error ?? `Request failed (${res.status})`);
      }
      const answer = (await res.json()) as TutorAnswer;
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content: answer.answer,
          citations: answer.citations,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      // Remove the optimistic user message? No — keep it visible so the
      // student can see what they asked, and re-send. Just surface the error.
    } finally {
      setPending(false);
    }
  }

  function onQuickAction(_key: QuickActionKey, preset: string) {
    setDraft(preset);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="
          flex w-full flex-col gap-4 sm:max-w-[480px]
        "
      >
        <header className="flex flex-col gap-1">
          <SheetTitle className="sr-only">Atlas chat</SheetTitle>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Atlas
          </p>
          <p className="text-sm text-muted-foreground">
            Ask anything about this class. Atlas has read everything you have.
          </p>
        </header>

        {/* Scrollable thread. */}
        <div
          ref={scrollRef}
          className="flex-1 space-y-4 overflow-y-auto pr-1"
        >
          {messages.length === 0 && !pending ? (
            <p className="text-sm text-muted-foreground">
              Tap a quick action below or just start typing.
            </p>
          ) : null}
          {messages.map((m, i) => (
            <AtlasMessage
              key={`${m.role}-${i}`}
              role={m.role}
              content={m.content}
              citations={m.citations}
            />
          ))}
          {pending ? <AtlasThinkingLine /> : null}
          {error ? (
            <p className="text-sm text-[var(--accent-spark,#DC2626)]">
              {error}
            </p>
          ) : null}
        </div>

        {/* Quick actions + composer pinned to bottom. */}
        <div className="flex flex-col gap-3">
          <AtlasQuickActions onPick={onQuickAction} />
          <AtlasComposer
            value={draft}
            onChange={setDraft}
            onSend={() => send()}
            disabled={pending}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
