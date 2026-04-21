"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Loader2,
  RotateCcw,
  Sparkles,
  CheckCircle2,
  X,
  ArrowLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { formatNextReview } from "@/lib/services/flashcard-scheduler";

// ── Flashcard review (SM-2 driven) ──────────────────────────────────────
//
// One card at a time. Space/click flips. After flipping, student picks
// one of four grade buttons (Again / Hard / Good / Easy). Each POSTs to
// /review, which updates the schedule and returns the next due time.
//
// The deck is fetched once from /due and advanced locally; when it runs
// out we either show the summary or, if the student asked to keep going,
// try to generate more via /generate.

interface CardFromServer {
  flashcardId: string;
  front: string;
  back: string;
  concept: { id: string; name: string } | null;
  state: "new" | "review";
}

interface FlashcardReviewProps {
  courseId: string;
  conceptId?: string | null; // optional scope
  onClose?: () => void; // called when user taps back / finishes
}

const GRADES = [
  { label: "Again", value: 0, hint: "< 1 min" },
  { label: "Hard", value: 1, hint: "1–3 days" },
  { label: "Good", value: 2, hint: "1–6 days" },
  { label: "Easy", value: 3, hint: "6+ days" },
] as const;

export function FlashcardReview({
  courseId,
  conceptId,
  onClose,
}: FlashcardReviewProps) {
  const [cards, setCards] = useState<CardFromServer[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<number | null>(null);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [nextDueTexts, setNextDueTexts] = useState<Map<string, string>>(new Map());
  const [generating, setGenerating] = useState(false);

  const current = cards[index];
  const finished = cards.length > 0 && index >= cards.length;

  const fetchDue = useCallback(async () => {
    setLoading(true);
    try {
      const url = new URL(
        `/api/student/flashcards/${courseId}/due`,
        window.location.origin,
      );
      url.searchParams.set("limit", "20");
      if (conceptId) url.searchParams.set("conceptId", conceptId);
      const res = await fetch(url.toString());
      if (!res.ok) throw new Error("Couldn't load flashcards");
      const data = (await res.json()) as { cards: CardFromServer[] };
      setCards(data.cards);
      setIndex(0);
      setFlipped(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Load failed");
    } finally {
      setLoading(false);
    }
  }, [courseId, conceptId]);

  useEffect(() => {
    void fetchDue();
  }, [fetchDue]);

  async function grade(value: 0 | 1 | 2 | 3) {
    if (!current || saving !== null) return;
    setSaving(value);
    try {
      const res = await fetch(
        `/api/student/flashcard-reviews/${current.flashcardId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ grade: value }),
        },
      );
      if (!res.ok) throw new Error("Save failed");
      const data = (await res.json()) as { nextDueAt: string };
      setNextDueTexts((prev) => {
        const next = new Map(prev);
        next.set(current.flashcardId, formatNextReview(new Date(data.nextDueAt)));
        return next;
      });
      setReviewedCount((n) => n + 1);
      setFlipped(false);
      setIndex((i) => i + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(null);
    }
  }

  async function generateMore() {
    setGenerating(true);
    try {
      const res = await fetch(
        `/api/student/flashcards/${courseId}/generate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conceptId, count: 5 }),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Couldn't generate cards");
      }
      toast.success("Fresh cards added — loading…");
      await fetchDue();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Generation failed");
    } finally {
      setGenerating(false);
    }
  }

  // Keyboard shortcuts: space flip, 1..4 grade.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!current || saving !== null) return;
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        void grade((parseInt(e.key, 10) - 1) as 0 | 1 | 2 | 3);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, flipped, saving]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (cards.length === 0) {
    return (
      <div className="rounded-xl border bg-card p-8 text-center space-y-4">
        <Sparkles className="h-10 w-10 text-primary mx-auto opacity-60" />
        <div>
          <p className="text-sm font-semibold">No cards yet</p>
          <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
            Generate an AI deck from your course materials to start studying with spaced repetition.
          </p>
        </div>
        <Button onClick={generateMore} disabled={generating}>
          {generating ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4 mr-2" />
          )}
          Generate my first cards
        </Button>
        {onClose && (
          <Button variant="ghost" size="sm" onClick={onClose}>
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back
          </Button>
        )}
      </div>
    );
  }

  if (finished) {
    return (
      <div className="rounded-xl border bg-card p-8 text-center space-y-4">
        <CheckCircle2 className="h-12 w-12 text-success mx-auto" />
        <div>
          <p className="text-lg font-semibold">
            {reviewedCount} card{reviewedCount === 1 ? "" : "s"} reviewed
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            You&rsquo;re up to date. Come back when more cards are due.
          </p>
        </div>
        <div className="flex gap-2 justify-center flex-wrap">
          <Button onClick={generateMore} variant="outline" disabled={generating}>
            {generating ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4 mr-2" />
            )}
            Generate more cards
          </Button>
          <Button onClick={fetchDue} variant="ghost">
            <RotateCcw className="h-4 w-4 mr-1.5" />
            Refresh queue
          </Button>
          {onClose && (
            <Button onClick={onClose}>
              <ArrowLeft className="h-4 w-4 mr-1.5" />
              Done
            </Button>
          )}
        </div>
      </div>
    );
  }

  const progressPct = Math.round(((index) / cards.length) * 100);

  return (
    <div className="rounded-xl border bg-card">
      {/* Header / progress */}
      <div className="flex items-center gap-2 border-b px-4 py-2.5">
        <div className="flex-1">
          <div className="h-1.5 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
        <span className="text-xs text-muted-foreground tabular-nums shrink-0">
          {index + 1} / {cards.length}
        </span>
        {onClose && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0"
            onClick={onClose}
            aria-label="Close review"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Card */}
      <div
        className={cn(
          "min-h-[260px] flex flex-col items-center justify-center px-6 py-10 cursor-pointer select-none",
          "transition-colors",
        )}
        onClick={() => setFlipped((f) => !f)}
        role="button"
        tabIndex={0}
      >
        {current.concept && (
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground mb-4">
            {current.concept.name}
          </p>
        )}
        <div className="text-center max-w-xl">
          <p
            className={cn(
              "text-xl leading-relaxed",
              flipped ? "text-foreground" : "font-semibold text-foreground",
            )}
          >
            {flipped ? current.back : current.front}
          </p>
        </div>
        {!flipped && (
          <p className="text-xs text-muted-foreground mt-8">
            Click or press <kbd className="px-1.5 py-0.5 rounded border bg-muted text-[10px]">Space</kbd>{" "}
            to reveal
          </p>
        )}
      </div>

      {/* Grade buttons — shown only once flipped */}
      {flipped ? (
        <div className="grid grid-cols-4 gap-0 border-t">
          {GRADES.map((g) => (
            <button
              key={g.value}
              type="button"
              onClick={() => grade(g.value as 0 | 1 | 2 | 3)}
              disabled={saving !== null}
              className={cn(
                "flex flex-col items-center gap-0.5 py-4 text-sm font-medium border-r last:border-r-0 transition-colors",
                g.value === 0 && "hover:bg-destructive/10 text-destructive",
                g.value === 1 && "hover:bg-warning/10 text-warning",
                g.value === 2 && "hover:bg-primary/10 text-primary",
                g.value === 3 && "hover:bg-success/10 text-success",
                saving === g.value && "bg-muted",
              )}
            >
              {saving === g.value ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span>{g.label}</span>
                  <span className="text-[10px] text-muted-foreground font-normal">
                    {g.hint} <kbd className="px-1 rounded border bg-muted text-[9px]">{g.value + 1}</kbd>
                  </span>
                </>
              )}
            </button>
          ))}
        </div>
      ) : (
        <div className="border-t p-3 flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Reviewed today: <span className="font-semibold">{reviewedCount}</span>
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setFlipped(true)}
          >
            Show answer
          </Button>
        </div>
      )}

      {/* Last-graded feedback */}
      {index > 0 && cards[index - 1] && nextDueTexts.get(cards[index - 1].flashcardId) && (
        <div className="border-t bg-muted/20 px-4 py-2">
          <p className="text-[11px] text-muted-foreground">
            Last card scheduled for review in{" "}
            <span className="font-medium">
              {nextDueTexts.get(cards[index - 1].flashcardId)}
            </span>
          </p>
        </div>
      )}
    </div>
  );
}
