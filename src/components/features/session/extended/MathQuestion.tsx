"use client";

import { useEffect, useRef, useState } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

/**
 * Phase 18 — MATH_DERIVATION input. Student types LaTeX in a textarea;
 * a live KaTeX preview renders below. On submit we hand the raw LaTeX
 * to the math grading service.
 */
export function MathQuestion({
  variables,
  onSubmit,
  isSubmitting,
}: {
  variables: string[];
  onSubmit: (latex: string) => void;
  isSubmitting: boolean;
}) {
  const [latex, setLatex] = useState("");
  const [renderError, setRenderError] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);

  // Renders KaTeX into the DOM ref — synchronising with an external
  // imperative library. Errors during render flow back into renderError
  // state. The rule's "external system" exception applies.
  useEffect(() => {
    if (!previewRef.current) return;
    if (latex.trim().length === 0) {
      previewRef.current.innerHTML = "";
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRenderError(null);
      return;
    }
    try {
      katex.render(latex, previewRef.current, {
        throwOnError: true,
        displayMode: true,
      });
      setRenderError(null);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : String(err));
    }
  }, [latex]);

  return (
    <div className="space-y-3">
      <textarea
        value={latex}
        onChange={(e) => setLatex(e.target.value)}
        disabled={isSubmitting}
        placeholder="Type your derivation in LaTeX (e.g. \\frac{d}{dx}(x^2) = 2x)"
        rows={4}
        className="w-full rounded-lg border border-border/60 bg-card px-3 py-2 text-sm font-mono focus:border-primary focus:outline-none resize-none"
      />

      {variables.length > 0 && (
        <p className="text-[11px] text-muted-foreground">
          Allowed variables: {variables.map((v) => `\`${v}\``).join(", ")}
        </p>
      )}

      <div className="rounded-lg border border-border/60 bg-muted/30 px-4 py-4 min-h-[60px] flex items-center justify-center">
        {latex.trim().length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Preview appears here as you type.
          </p>
        ) : renderError ? (
          <p className="text-xs text-rose-600 dark:text-rose-400 font-mono">
            {renderError}
          </p>
        ) : (
          <div ref={previewRef} className="text-foreground" />
        )}
      </div>

      <Button
        size="lg"
        onClick={() => onSubmit(latex)}
        disabled={
          isSubmitting || latex.trim().length === 0 || renderError !== null
        }
        className="w-full rounded-xl font-bold text-base"
      >
        {isSubmitting ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          "Submit answer"
        )}
      </Button>
    </div>
  );
}
