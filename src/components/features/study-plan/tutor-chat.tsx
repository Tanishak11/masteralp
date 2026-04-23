"use client";

import { useState, useRef, useEffect } from "react";
import {
  Send,
  Sparkles,
  Loader2,
  X,
  FileText,
  BookOpen,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

// ── Always-visible AI tutor chat ────────────────────────────────────────
//
// Sits on the Study tab below the concept graph. Chats the whole time
// the student is on the page — never hidden in a tab or drawer.
// Course-wide by default; auto-scopes to a concept when the student clicks
// a node on the graph.

type Role = "user" | "assistant";

interface Citation {
  topic: string;
  snippet: string;
}

interface Message {
  role: Role;
  content: string;
  citations?: Citation[];
  suggestedTopic?: string | null;
}

interface TutorChatProps {
  courseId: string;
  scopedConcept?: { id: string; name: string } | null;
  onClearScope?: () => void;
  onStartSession?: (topicName: string) => void;
  className?: string;
}

const SUGGESTED_PROMPTS_GENERIC = [
  "Summarize the most important ideas in this course.",
  "What topic should I study next?",
  "Give me a hard practice question.",
];

export function TutorChat({
  courseId,
  scopedConcept,
  onClearScope,
  onStartSession,
  className,
}: TutorChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);

  // Scroll to bottom on new message.
  useEffect(() => {
    if (threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
  }, [messages, sending]);

  // Concept-scoped suggested prompts (override generic when a concept is selected).
  const suggestions = scopedConcept
    ? [
        `Explain ${scopedConcept.name} like I'm 15.`,
        `What's a common mistake people make with ${scopedConcept.name}?`,
        `Quiz me on ${scopedConcept.name}.`,
      ]
    : SUGGESTED_PROMPTS_GENERIC;

  async function send(question: string) {
    const q = question.trim();
    if (!q || sending) return;

    const userMsg: Message = { role: "user", content: q };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSending(true);

    try {
      const res = await fetch(`/api/student/tutor/${courseId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          conceptId: scopedConcept?.id,
          history: messages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Tutor request failed");
      }
      const data = (await res.json()) as {
        answer: string;
        citations: Citation[];
        suggestedTopic: string | null;
      };
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.answer,
          citations: data.citations,
          suggestedTopic: data.suggestedTopic,
        },
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Tutor couldn't respond");
      // Roll back the user message on error so they can try again cleanly.
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setSending(false);
    }
  }

  function clearChat() {
    setMessages([]);
  }

  return (
    <div className={cn("flex flex-col rounded-xl border bg-card", className)}>
      {/* Header */}
      <div className="flex items-center gap-2.5 px-4 py-3 border-b shrink-0">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 shrink-0">
          <Sparkles className="h-4 w-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold">Ask the AI tutor</p>
          {scopedConcept ? (
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="text-xs text-muted-foreground">Asking about:</span>
              <Badge variant="outline" className="text-[11px] gap-1">
                {scopedConcept.name}
                <button
                  type="button"
                  onClick={() => onClearScope?.()}
                  className="hover:text-foreground transition-colors"
                  aria-label="Clear concept scope"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground mt-0.5">
              Grounded in your course materials
            </p>
          )}
        </div>
        {messages.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearChat}
            className="h-7 px-2 text-xs text-muted-foreground"
          >
            <Trash2 className="h-3.5 w-3.5 mr-1" />
            Clear
          </Button>
        )}
      </div>

      {/* Thread */}
      <div
        ref={threadRef}
        className="flex-1 min-h-[240px] max-h-[420px] overflow-y-auto px-4 py-4 space-y-4"
      >
        {messages.length === 0 && !sending && (
          <div className="space-y-3 py-4">
            <p className="text-sm text-muted-foreground">
              Ask anything about{" "}
              {scopedConcept ? (
                <span className="font-medium text-foreground">
                  {scopedConcept.name}
                </span>
              ) : (
                <span className="font-medium text-foreground">this course</span>
              )}
              . I&rsquo;ll ground my answers in your professor&rsquo;s materials.
            </p>
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="inline-flex items-center gap-1.5 rounded-full border bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                >
                  <Sparkles className="h-3 w-3" />
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <MessageBubble
            key={i}
            message={m}
            onStartSession={onStartSession}
          />
        ))}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Thinking…
          </div>
        )}
      </div>

      {/* Input */}
      <form
        className="border-t p-3 flex gap-2 shrink-0"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <Textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          placeholder={
            scopedConcept
              ? `Ask about ${scopedConcept.name}…`
              : "Ask about this course…"
          }
          className="min-h-0 h-10 resize-none py-2.5 text-sm"
          rows={1}
          disabled={sending}
        />
        <Button
          type="submit"
          size="sm"
          disabled={sending || !input.trim()}
          className="shrink-0 h-10 w-10 p-0"
          aria-label="Send"
        >
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}

// ── Message bubble ──────────────────────────────────────────────────────

function MessageBubble({
  message,
  onStartSession,
}: {
  message: Message;
  onStartSession?: (topic: string) => void;
}) {
  const isUser = message.role === "user";
  const [expandedCitation, setExpandedCitation] = useState<number | null>(null);

  return (
    <div className={cn("flex gap-3", isUser && "flex-row-reverse")}>
      <div
        className={cn(
          "h-7 w-7 rounded-full flex items-center justify-center shrink-0",
          isUser ? "bg-muted" : "bg-primary/10",
        )}
      >
        {isUser ? (
          <span className="text-[11px] font-semibold">You</span>
        ) : (
          <Sparkles className="h-3.5 w-3.5 text-primary" />
        )}
      </div>
      <div className="flex-1 min-w-0 space-y-2">
        <div
          className={cn(
            "inline-block max-w-full rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap",
            isUser
              ? "bg-primary text-primary-foreground"
              : "bg-muted/40 text-foreground",
          )}
        >
          {message.content}
        </div>

        {/* Citations — topic header + snippet on click. No outbound links
            to a material page: students don't have one. */}
        {!isUser && message.citations && message.citations.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-1.5 items-center">
              <span className="text-[11px] text-muted-foreground font-medium uppercase tracking-wider mr-1">
                Sources:
              </span>
              {message.citations.map((c, i) => {
                const isOpen = expandedCitation === i;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setExpandedCitation(isOpen ? null : i)}
                    aria-expanded={isOpen}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md border bg-background px-2 py-0.5 text-[11px] transition-colors hover:bg-muted",
                      isOpen && "bg-muted"
                    )}
                  >
                    <FileText className="h-3 w-3" />
                    <span className="truncate max-w-[200px]">{c.topic}</span>
                  </button>
                );
              })}
            </div>
            {expandedCitation !== null && message.citations[expandedCitation] && (
              <div className="rounded-md border bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground whitespace-pre-wrap">
                {message.citations[expandedCitation].snippet}
              </div>
            )}
          </div>
        )}

        {/* Practice CTA */}
        {!isUser && message.suggestedTopic && onStartSession && (
          <button
            type="button"
            onClick={() => onStartSession(message.suggestedTopic!)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            <BookOpen className="h-3 w-3" />
            Try a practice question on this
          </button>
        )}
      </div>
    </div>
  );
}
