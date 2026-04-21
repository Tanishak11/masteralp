"use client";

import { useEffect, useState } from "react";
import { Loader2, RefreshCw, Sparkles, ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

// ── Worked example ──────────────────────────────────────────────────────
//
// Fetches (GET) or regenerates (POST) an AI worked example for a concept.
// Each step has a hint + full reveal; the student expands steps at their
// own pace.

interface WorkedStep {
  hint: string;
  reveal: string;
}

interface WorkedExampleData {
  id: string;
  problem: string;
  steps: WorkedStep[];
  finalAnswer: string | null;
  whyItWorks: string | null;
  cached: boolean;
}

export function WorkedExample({ conceptId }: { conceptId: string }) {
  const [data, setData] = useState<WorkedExampleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [openSteps, setOpenSteps] = useState<Set<number>>(new Set());
  const [showHintOnly, setShowHintOnly] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/student/concepts/${conceptId}/worked-example`,
        );
        if (!res.ok) throw new Error("Couldn't load example");
        const body = (await res.json()) as WorkedExampleData;
        if (!cancelled) setData(body);
      } catch (err) {
        if (!cancelled) {
          toast.error(err instanceof Error ? err.message : "Load failed");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [conceptId]);

  async function regenerate() {
    setRegenerating(true);
    try {
      const res = await fetch(
        `/api/student/concepts/${conceptId}/worked-example`,
        { method: "POST" },
      );
      if (!res.ok) throw new Error("Couldn't regenerate");
      const body = (await res.json()) as WorkedExampleData;
      setData(body);
      setOpenSteps(new Set());
      setShowHintOnly(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Regenerate failed");
    } finally {
      setRegenerating(false);
    }
  }

  function toggleStep(i: number) {
    setOpenSteps((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border bg-card p-6 text-center space-y-2">
        <p className="text-sm font-medium">No worked example yet</p>
        <Button onClick={regenerate} disabled={regenerating} variant="outline">
          {regenerating ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4 mr-2" />
          )}
          Generate one
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Problem */}
      <div className="rounded-xl border bg-primary/5 p-4">
        <p className="text-[11px] uppercase tracking-wider text-primary font-semibold mb-1.5">
          Problem
        </p>
        <p className="text-sm leading-relaxed whitespace-pre-wrap">{data.problem}</p>
      </div>

      {/* Steps */}
      <div className="space-y-2">
        {data.steps.map((step, i) => {
          const isOpen = openSteps.has(i);
          return (
            <div
              key={i}
              className="rounded-lg border bg-card overflow-hidden"
            >
              <button
                type="button"
                onClick={() => toggleStep(i)}
                className="w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-muted/30 transition-colors"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary text-xs font-semibold shrink-0">
                  {i + 1}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">
                    {showHintOnly && !isOpen ? step.hint : step.hint}
                  </p>
                  {!isOpen && (
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Click to reveal the full step
                    </p>
                  )}
                </div>
                {isOpen ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                )}
              </button>
              {isOpen && (
                <div className="px-4 pb-4 pl-[52px]">
                  <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
                    {step.reveal}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Final answer */}
      {data.finalAnswer && (
        <div className="rounded-xl border bg-success/5 p-4">
          <p className="text-[11px] uppercase tracking-wider text-success font-semibold mb-1.5">
            Final answer
          </p>
          <p className="text-sm font-medium whitespace-pre-wrap">
            {data.finalAnswer}
          </p>
        </div>
      )}

      {/* Why it works */}
      {data.whyItWorks && (
        <div className="rounded-xl border bg-muted/30 p-4">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1.5">
            Why it works
          </p>
          <p className="text-sm leading-relaxed whitespace-pre-wrap">
            {data.whyItWorks}
          </p>
        </div>
      )}

      {/* Actions */}
      <div className="flex justify-between items-center pt-2">
        <Button
          onClick={() => {
            setOpenSteps(new Set(data.steps.map((_, i) => i)));
            setShowHintOnly(false);
          }}
          variant="ghost"
          size="sm"
          className={cn(
            openSteps.size === data.steps.length && "invisible",
          )}
        >
          Reveal all steps
        </Button>
        <Button
          onClick={regenerate}
          variant="outline"
          size="sm"
          disabled={regenerating}
        >
          {regenerating ? (
            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
          )}
          Try a similar one
        </Button>
      </div>
    </div>
  );
}
