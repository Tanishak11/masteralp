"use client";

import { useEffect, useRef, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Send, Sparkles } from "lucide-react";
import type { AssignmentChatTurn } from "@/lib/types/assignments";

const DISCLAIMER =
  "This assistant is here to help you understand the assignment, not replace your own work.";

export function AssignmentChat({
  courseId,
  assignmentId,
  initialMessages,
}: {
  courseId: string;
  assignmentId: string;
  initialMessages: AssignmentChatTurn[];
}) {
  const [messages, setMessages] = useState<AssignmentChatTurn[]>(initialMessages);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  async function handleSend(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const message = input.trim();
    if (!message || sending) return;
    setSending(true);
    const optimistic: AssignmentChatTurn = {
      id: `tmp-${Date.now()}`,
      role: "user",
      content: message,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setInput("");
    try {
      const res = await fetch(
        `/api/student/courses/${courseId}/assignments/${assignmentId}/chat`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      setMessages((prev) => [
        ...prev,
        {
          id: data.turnId,
          role: "assistant",
          content: data.answer,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content:
            err instanceof Error
              ? `I couldn't reply just now: ${err.message}. Please try again.`
              : "Something went wrong. Please try again.",
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">Assignment helper</h3>
        </div>
        <p className="text-xs text-muted-foreground">{DISCLAIMER}</p>

        <div
          ref={scrollRef}
          className="max-h-80 overflow-y-auto rounded-md border bg-muted/20 p-3 space-y-3"
        >
          {messages.length === 0 ? (
            <p className="text-xs text-muted-foreground py-6 text-center">
              Ask a question about the assignment to get started.
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-md px-3 py-2 text-sm whitespace-pre-wrap ${
                    m.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "bg-background border"
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))
          )}
          {sending && (
            <div className="flex justify-start">
              <div className="bg-background border rounded-md px-3 py-2 text-sm text-muted-foreground">
                Thinking...
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleSend} className="flex gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Ask about the assignment..."
            rows={2}
            className="resize-none"
            disabled={sending}
          />
          <Button type="submit" disabled={sending || !input.trim()}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
