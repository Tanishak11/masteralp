"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { StudentLectureSseEvent } from "@/lib/types/lecture";

/**
 * Phase 14 — student "live class" surface.
 *
 * Subscribes to the active session's student SSE stream. When the prof
 * fires a pulse, a modal pops with a 1–5 rating. Posts back to the
 * pulse/answer endpoint.
 */
export function LectureNowClient({ courseId }: { courseId: string }) {
  const [connected, setConnected] = useState<"connecting" | "live" | "ended" | "error">(
    "connecting",
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<{
    promptTs: string;
    conceptId: string | null;
    conceptName: string | null;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [thanks, setThanks] = useState<string | null>(null);

  useEffect(() => {
    const es = new EventSource(
      `/api/student/courses/${courseId}/lecture/now/stream`,
    );
    es.onopen = () => setConnected("live");
    es.onmessage = (msg) => {
      try {
        const ev = JSON.parse(msg.data) as StudentLectureSseEvent;
        if (ev.type === "pulse_prompt") {
          setPrompt({
            promptTs: ev.promptTs,
            conceptId: ev.conceptId,
            conceptName: ev.conceptName,
          });
          setThanks(null);
        } else if (ev.type === "session_ended") {
          setConnected("ended");
          setPrompt(null);
        }
      } catch {
        /* heartbeats */
      }
    };
    es.onerror = () => {
      setConnected("error");
      setErrorMessage(
        "Couldn't connect to the live session. Either no class is live or the connection dropped.",
      );
    };
    return () => es.close();
  }, [courseId]);

  const handleAnswer = useCallback(
    async (rating: number) => {
      if (!prompt) return;
      setSubmitting(true);
      try {
        const res = await fetch(
          `/api/student/courses/${courseId}/lecture/now/pulse/answer`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ rating, conceptId: prompt.conceptId }),
          },
        );
        if (!res.ok) {
          setErrorMessage(`Answer failed (HTTP ${res.status})`);
          return;
        }
        setThanks("Thanks — your answer is in.");
        setPrompt(null);
      } finally {
        setSubmitting(false);
      }
    },
    [courseId, prompt],
  );

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border/40 bg-card p-6">
        <div className="flex items-center gap-2 mb-2">
          <Radio
            className={cn(
              "h-4 w-4",
              connected === "live"
                ? "text-emerald-500"
                : connected === "ended"
                  ? "text-muted-foreground"
                  : "text-amber-500",
            )}
          />
          <p className="text-sm font-semibold">
            {connected === "connecting" && "Connecting to the live class…"}
            {connected === "live" && "You're in the live class."}
            {connected === "ended" && "Class ended."}
            {connected === "error" && "Not connected."}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          When your professor fires a pulse, a quick check appears here. Keep this
          tab open during lecture.
        </p>
        {errorMessage && (
          <p className="text-xs text-rose-600 dark:text-rose-400 mt-2">{errorMessage}</p>
        )}
        {thanks && (
          <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-2">
            {thanks}
          </p>
        )}
      </div>

      {prompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="bg-card border border-border rounded-2xl p-6 max-w-md w-full mx-4 shadow-xl space-y-4">
            <div>
              <p className="text-sm font-semibold mb-1">How clear was that?</p>
              {prompt.conceptName && (
                <p className="text-xs text-muted-foreground">
                  Topic: {prompt.conceptName}
                </p>
              )}
            </div>
            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 4, 5].map((rating) => (
                <Button
                  key={rating}
                  variant="outline"
                  size="lg"
                  disabled={submitting}
                  onClick={() => handleAnswer(rating)}
                  className="h-12 text-base font-bold"
                >
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : rating}
                </Button>
              ))}
            </div>
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>1 = lost</span>
              <span>5 = crystal clear</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
