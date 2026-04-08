"use client";

import { useState, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, Sparkles, RefreshCcw } from "lucide-react";

interface Props {
  conceptName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ExplainDialog({ conceptName, open, onOpenChange }: Props) {
  const [explanation, setExplanation] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchExplanation = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ concept: conceptName }),
      });
      if (res.ok) {
        const data = await res.json();
        setExplanation(data.explanation);
      } else {
        setExplanation(
          "Unable to generate an explanation right now. Try reviewing your course materials for this topic."
        );
      }
    } catch {
      setExplanation("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [conceptName]);

  function handleOpenChange(v: boolean) {
    onOpenChange(v);
    if (v && !explanation && !loading) {
      fetchExplanation();
    }
    if (!v) {
      setExplanation(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-amber-500" />
            Explain: {conceptName}
          </DialogTitle>
        </DialogHeader>

        <div className="min-h-[120px]">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Generating explanation...
            </div>
          ) : explanation ? (
            <div className="space-y-4">
              <div className="prose prose-sm dark:prose-invert max-w-none whitespace-pre-wrap text-sm leading-relaxed">
                {explanation}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchExplanation}
                className="gap-1.5"
              >
                <RefreshCcw className="h-3.5 w-3.5" />
                Regenerate
              </Button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
