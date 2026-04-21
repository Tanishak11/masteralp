"use client";

import { useState } from "react";
import { Check, Loader2, SquarePen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";

// ── Response row on the per-attempt grading page ────────────────────────
//
// Renders one AttemptResponse, including:
//   • The question prompt (read-only)
//   • Any typed text the student entered
//   • The handwritten-answer photo thumbnail (click to zoom full-screen)
//   • AI grade chip + transcript + rubric checklist (if vision already ran)
//   • "Approve AI" and "Override" controls that PATCH back to the server

interface AiExplanation {
  rationale: string;
  rubricChecklist?: Array<{ criterion: string; met: boolean; note: string }>;
  illegible?: boolean;
}

interface GradingResponseRowProps {
  attemptId: string;
  responseId: string;
  questionPrompt: string;
  questionType: string;
  questionPoints: number;
  typedText: string | null;
  photoSignedUrl: string | null;
  photoMimeType: string | null;
  photoTranscript: string | null;
  aiScore: number | null;
  aiScoreConfidence: number | null;
  aiExplanation: AiExplanation | null;
  awardedPoints: number | null;
  manualOverride: boolean;
}

export function GradingResponseRow(props: GradingResponseRowProps) {
  const {
    attemptId,
    responseId,
    questionPrompt,
    questionPoints,
    typedText,
    photoSignedUrl,
    photoMimeType,
    photoTranscript,
    aiScore,
    aiScoreConfidence,
    aiExplanation,
    awardedPoints: initialAwarded,
    manualOverride: initialOverride,
  } = props;

  const [awardedPoints, setAwardedPoints] = useState<number | null>(initialAwarded);
  const [manualOverride, setManualOverride] = useState(initialOverride);
  const [overrideInput, setOverrideInput] = useState(
    initialAwarded != null ? String(initialAwarded) : ""
  );
  const [saving, setSaving] = useState<"approve" | "override" | null>(null);

  async function handleApprove() {
    setSaving("approve");
    try {
      const res = await fetch(
        `/api/attempts/${attemptId}/responses/${responseId}/grade`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ approveAi: true }),
        }
      );
      if (!res.ok) throw new Error("Approve failed");
      const data = await res.json();
      setAwardedPoints(data.awardedPoints);
      setManualOverride(false);
      toast.success("AI score approved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Approve failed");
    } finally {
      setSaving(null);
    }
  }

  async function handleOverride() {
    const parsed = parseFloat(overrideInput);
    if (Number.isNaN(parsed)) {
      toast.error("Enter a number 0–" + questionPoints);
      return;
    }
    setSaving("override");
    try {
      const res = await fetch(
        `/api/attempts/${attemptId}/responses/${responseId}/grade`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ overridePoints: parsed }),
        }
      );
      if (!res.ok) throw new Error("Override failed");
      const data = await res.json();
      setAwardedPoints(data.awardedPoints);
      setManualOverride(true);
      toast.success("Grade saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Override failed");
    } finally {
      setSaving(null);
    }
  }

  const isPdf = photoMimeType === "application/pdf";

  return (
    <div className="rounded-lg border p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <p className="text-sm font-medium leading-relaxed flex-1">{questionPrompt}</p>
        <Badge variant="secondary" className="shrink-0">{questionPoints} pts</Badge>
      </div>

      {typedText && (
        <div className="rounded-md bg-muted/30 p-3">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Typed answer</p>
          <p className="text-sm whitespace-pre-wrap">{typedText}</p>
        </div>
      )}

      {photoSignedUrl && !isPdf && (
        <div className="flex items-start gap-3">
          <Dialog>
            <DialogTrigger
              render={
                // eslint-disable-next-line jsx-a11y/alt-text, @next/next/no-img-element
                <img
                  src={photoSignedUrl}
                  alt="Handwritten answer"
                  className="h-32 w-32 rounded-md object-cover border cursor-zoom-in hover:opacity-90"
                />
              }
            />
            <DialogContent className="max-w-4xl p-0 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photoSignedUrl}
                alt="Handwritten answer full"
                className="w-full h-auto"
              />
            </DialogContent>
          </Dialog>
          <div className="flex-1">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">Handwritten photo</p>
            <p className="text-xs text-muted-foreground">Click to zoom.</p>
            {photoTranscript && (
              <details className="mt-2">
                <summary className="text-xs text-primary cursor-pointer select-none">
                  AI transcription
                </summary>
                <p className="mt-1 text-sm whitespace-pre-wrap rounded bg-muted/40 p-2">
                  {photoTranscript}
                </p>
              </details>
            )}
          </div>
        </div>
      )}

      {photoSignedUrl && isPdf && (
        <div>
          <a href={photoSignedUrl} target="_blank" rel="noreferrer" className="text-sm text-primary underline">
            Open PDF submission
          </a>
        </div>
      )}

      {/* AI score section */}
      {aiScore != null && aiExplanation && (
        <div className="rounded-md border border-primary/20 bg-primary/5 p-3 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Badge className="bg-primary text-primary-foreground">
                AI: {aiScore}/{questionPoints}
              </Badge>
              {aiScoreConfidence != null && (
                <span className="text-xs text-muted-foreground">
                  {Math.round(aiScoreConfidence * 100)}% confidence
                </span>
              )}
              {aiExplanation.illegible && (
                <Badge variant="destructive" className="text-xs">Illegible</Badge>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={handleApprove}
              disabled={saving !== null || manualOverride}
            >
              {saving === "approve" ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="mr-1.5 h-3.5 w-3.5" />
              )}
              Approve AI
            </Button>
          </div>
          {aiExplanation.rationale && (
            <p className="text-sm">{aiExplanation.rationale}</p>
          )}
          {aiExplanation.rubricChecklist && aiExplanation.rubricChecklist.length > 0 && (
            <ul className="space-y-1">
              {aiExplanation.rubricChecklist.map((c, i) => (
                <li key={i} className="flex items-start gap-2 text-xs">
                  <span className={c.met ? "text-success" : "text-destructive"}>
                    {c.met ? "✓" : "✗"}
                  </span>
                  <span className="flex-1">
                    <span className="font-medium">{c.criterion}</span>
                    {c.note && <span className="text-muted-foreground"> — {c.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {aiScore == null && photoSignedUrl && (
        <div className="rounded-md border border-warning/30 bg-warning/5 p-3 text-xs text-warning-foreground">
          AI could not grade this photo automatically — review manually.
        </div>
      )}

      {/* Manual override */}
      <div className="flex items-center gap-2 pt-2 border-t">
        <SquarePen className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm text-muted-foreground">Override:</span>
        <Input
          type="number"
          min={0}
          max={questionPoints}
          step={1}
          value={overrideInput}
          onChange={(e) => setOverrideInput(e.target.value)}
          className="w-20 h-8 text-sm"
        />
        <span className="text-sm text-muted-foreground">/ {questionPoints}</span>
        <Button size="sm" onClick={handleOverride} disabled={saving !== null}>
          {saving === "override" ? (
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
          ) : null}
          Save
        </Button>
        {awardedPoints != null && (
          <span className="ml-auto text-sm">
            Final:{" "}
            <span className="font-semibold">
              {awardedPoints}/{questionPoints}
            </span>
            {manualOverride && (
              <Badge variant="outline" className="ml-2 text-[10px]">Manual</Badge>
            )}
          </span>
        )}
      </div>
    </div>
  );
}
