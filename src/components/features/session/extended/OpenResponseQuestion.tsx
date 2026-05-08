"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

/**
 * Phase 18 — OPEN_RESPONSE_RUBRIC input. Long-form text with the
 * rubric criteria visible in a sidebar so the student can self-check
 * coverage before submitting.
 */
export function OpenResponseQuestion({
  criteria,
  onSubmit,
  isSubmitting,
}: {
  criteria: { name: string; description: string; maxScore: number }[];
  onSubmit: (text: string) => void;
  isSubmitting: boolean;
}) {
  const [text, setText] = useState("");

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={isSubmitting}
            placeholder="Write your response."
            rows={10}
            className="w-full rounded-lg border border-border/60 bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none resize-vertical"
          />
        </div>

        <div className="rounded-lg border border-border/60 bg-muted/30 px-3 py-3 space-y-2 max-h-[260px] overflow-auto">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">
            Graded on
          </p>
          {criteria.map((c) => (
            <div key={c.name}>
              <p className="text-xs font-semibold">
                {c.name}{" "}
                <span className="text-muted-foreground font-normal">
                  / {c.maxScore} pts
                </span>
              </p>
              <p className="text-[11px] text-muted-foreground leading-snug">
                {c.description}
              </p>
            </div>
          ))}
        </div>
      </div>

      <Button
        size="lg"
        onClick={() => onSubmit(text)}
        disabled={isSubmitting || text.trim().length === 0}
        className="w-full rounded-xl font-bold text-base"
      >
        {isSubmitting ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          "Submit response"
        )}
      </Button>
    </div>
  );
}
