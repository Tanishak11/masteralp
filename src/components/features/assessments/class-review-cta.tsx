"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Sparkles, RefreshCw, Check } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

const FOCUS_OPTIONS: Array<{
  key: "hardestQuestions" | "misconceptions" | "conceptRecap" | "discussionPrompts";
  label: string;
}> = [
  { key: "hardestQuestions", label: "Hardest questions (walkthroughs)" },
  { key: "misconceptions", label: "Misconceptions (what students got wrong)" },
  { key: "conceptRecap", label: "Concept recap" },
  { key: "discussionPrompts", label: "In-class discussion prompts" },
];

type Stage = { label: string; done: boolean };

const INITIAL_STAGES: Stage[] = [
  { label: "Aggregating class results", done: false },
  { label: "Asking the model", done: false },
  { label: "Parsing output", done: false },
];

interface Props {
  courseId: string;
  assessmentId: string;
  hasReview: boolean;
  hasAttempts: boolean;
}

export function ClassReviewCTA({
  courseId,
  assessmentId,
  hasReview,
  hasAttempts,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [stages, setStages] = useState<Stage[]>(INITIAL_STAGES);

  const [focus, setFocus] = useState<Record<string, boolean>>({
    hardestQuestions: true,
    misconceptions: true,
    conceptRecap: true,
    discussionPrompts: true,
  });
  const [length, setLength] = useState<"short" | "full">("short");
  const [addendum, setAddendum] = useState("");

  const ctaLabel = hasReview ? "Regenerate" : "Generate";
  const CtaIcon = hasReview ? RefreshCw : Sparkles;

  async function handleGenerate() {
    setGenerating(true);
    setStages(INITIAL_STAGES.map((s) => ({ ...s })));
    try {
      const res = await fetch(
        `/api/courses/${courseId}/assessments/${assessmentId}/class-review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            focus: {
              hardestQuestions: !!focus.hardestQuestions,
              misconceptions: !!focus.misconceptions,
              conceptRecap: !!focus.conceptRecap,
              discussionPrompts: !!focus.discussionPrompts,
            },
            length,
            promptAddendum: addendum.trim() || undefined,
          }),
        }
      );

      if (!res.ok) {
        let message = "Generation failed";
        try {
          const data = await res.json();
          message = data.message || data.error || message;
        } catch {
          // non-JSON
        }
        throw new Error(message);
      }

      let completePayload: { reviewId: string } | null = null;
      let errorMessage: string | null = null;

      for await (const { event, data } of readSSE(res)) {
        if (event === "stage") {
          const parsed = JSON.parse(data) as { stage: string; label?: string };
          setStages((prev) => markStageDone(prev, parsed.stage, parsed.label));
        } else if (event === "complete") {
          completePayload = JSON.parse(data);
          setStages((prev) => prev.map((s) => ({ ...s, done: true })));
        } else if (event === "error") {
          const parsed = JSON.parse(data) as { message?: string };
          errorMessage = parsed.message ?? "Generation failed";
        }
      }

      if (errorMessage) throw new Error(errorMessage);
      if (!completePayload) throw new Error("Stream ended without a result");

      toast.success("Class review ready");
      setOpen(false);
      router.push(
        `/professor/courses/${courseId}/assessments/${assessmentId}/class-review`
      );
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to generate review"
      );
      setGenerating(false);
    }
  }

  const noFocus = !Object.values(focus).some(Boolean);

  return (
    <>
      <Button
        size="sm"
        variant={hasReview ? "outline" : "default"}
        onClick={() => setOpen(true)}
        disabled={!hasAttempts}
        title={hasAttempts ? undefined : "No graded submissions yet"}
      >
        <CtaIcon className="mr-1.5 h-3.5 w-3.5" />
        {ctaLabel}
      </Button>

      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (generating) return; // don't let user close mid-stream
          setOpen(v);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Generate class review</DialogTitle>
            <DialogDescription>
              Build a ready-to-project recap from this assessment&apos;s results.
            </DialogDescription>
          </DialogHeader>

          {generating ? (
            <div className="space-y-2 py-2">
              {stages.map((s, i) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                  {s.done ? (
                    <Check className="h-4 w-4 text-success" />
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  )}
                  <span className={s.done ? "text-foreground" : "text-muted-foreground"}>
                    {s.label}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Include</Label>
                <div className="space-y-1.5">
                  {FOCUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() =>
                        setFocus((f) => ({ ...f, [opt.key]: !f[opt.key] }))
                      }
                      className={cn(
                        "flex w-full items-center gap-3 rounded-md border p-2.5 text-left text-sm transition-colors",
                        focus[opt.key]
                          ? "border-primary/30 bg-primary/5"
                          : "hover:bg-muted/40"
                      )}
                    >
                      <div
                        className={cn(
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                          focus[opt.key]
                            ? "bg-primary border-primary text-primary-foreground"
                            : "border-border"
                        )}
                      >
                        {focus[opt.key] && <Check className="h-3 w-3" />}
                      </div>
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
                {noFocus && (
                  <p className="text-xs text-destructive">
                    Pick at least one section.
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label>Length</Label>
                <RadioGroup
                  value={length}
                  onValueChange={(v) => setLength(v as "short" | "full")}
                  className="grid grid-cols-2 gap-2"
                >
                  <label
                    htmlFor="length-short"
                    className={cn(
                      "flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-sm",
                      length === "short"
                        ? "border-primary/30 bg-primary/5"
                        : "hover:bg-muted/40"
                    )}
                  >
                    <RadioGroupItem id="length-short" value="short" className="mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-medium">Short recap</p>
                      <p className="text-xs text-muted-foreground">~10 min</p>
                    </div>
                  </label>
                  <label
                    htmlFor="length-full"
                    className={cn(
                      "flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-sm",
                      length === "full"
                        ? "border-primary/30 bg-primary/5"
                        : "hover:bg-muted/40"
                    )}
                  >
                    <RadioGroupItem id="length-full" value="full" className="mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-medium">Full review</p>
                      <p className="text-xs text-muted-foreground">~30 min</p>
                    </div>
                  </label>
                </RadioGroup>
              </div>

              <div className="space-y-2">
                <Label htmlFor="addendum">Special instructions (optional)</Label>
                <Textarea
                  id="addendum"
                  value={addendum}
                  onChange={(e) => setAddendum(e.target.value.slice(0, 500))}
                  placeholder="e.g. emphasize unit analysis; skip question 7, already covered"
                  rows={2}
                  maxLength={500}
                />
                <p className="text-xs text-muted-foreground text-right tabular-nums">
                  {addendum.length} / 500
                </p>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={generating}
            >
              Cancel
            </Button>
            <Button
              onClick={handleGenerate}
              disabled={generating || noFocus}
            >
              {generating ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Generating…
                </>
              ) : (
                <>
                  <CtaIcon className="mr-1.5 h-3.5 w-3.5" />
                  {ctaLabel}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ── SSE helpers ────────────────────────────────────────────────────────────

async function* readSSE(
  response: Response
): AsyncGenerator<{ event: string; data: string }> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex;
    while ((sepIndex = buffer.indexOf("\n\n")) !== -1) {
      const raw = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);

      let event = "message";
      const dataLines: string[] = [];
      for (const line of raw.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }
      if (dataLines.length > 0) {
        yield { event, data: dataLines.join("\n") };
      }
    }
  }
}

function markStageDone(prev: Stage[], key: string, label?: string): Stage[] {
  // Resolve the stage key to an index in our ordered list. Accept the
  // server-emitted label as a fallback (for robustness against key drift).
  const KEY_TO_INDEX: Record<string, number> = {
    aggregating: 0,
    prompting: 1,
    parsing: 2,
  };
  const idx = KEY_TO_INDEX[key] ?? -1;
  if (idx < 0) return prev;
  return prev.map((s, i) => ({
    ...s,
    label: i === idx && label ? label : s.label,
    done: i < idx ? true : s.done,
  }));
}
