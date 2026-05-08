"use client";

import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

type ServedQuestion = {
  questionId: string;
  prompt: string;
  options: string[];
  type: string;
  difficulty: string;
  irt: { a: number; b: number };
  index: number;
};

type ItemServed = {
  questionId: string;
  isCorrect: boolean;
  abilityBefore: number;
  abilityAfter: number;
  info: number;
  irt: { a: number; b: number };
  servedAt: string;
  answeredAt: string;
};

type Snapshot = {
  testId: string;
  status: "ACTIVE" | "COMPLETED" | "ABORTED";
  conceptId: string;
  abilityInit: number;
  abilityCurrent: number;
  seCurrent: number;
  itemsServed: ItemServed[];
  itemCap: number;
  targetSE: number;
  estimatedRemaining: number;
  outstandingQuestion: ServedQuestion | null;
};

type AnswerResult = {
  isCorrect: boolean;
  abilityAfter: number;
  seAfter: number;
  next: ServedQuestion | null;
  finished: boolean;
  finishReason: "se" | "cap" | "exhausted" | null;
};

type Props = {
  initialSnapshot: Snapshot;
  testId: string;
  exitHref: string;
};

const FEEDBACK_DELAY_MS = 1100;

export function AdaptiveTestPlayer({
  initialSnapshot,
  testId,
  exitHref,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [snapshot, setSnapshot] = useState<Snapshot>(initialSnapshot);
  const [current, setCurrent] = useState<ServedQuestion | null>(
    initialSnapshot.outstandingQuestion,
  );
  const [selected, setSelected] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<AnswerResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const serveCount = snapshot.itemsServed.length;
  const total = serveCount + (snapshot.estimatedRemaining || 0);
  const progressPct = total > 0 ? Math.min(100, (serveCount / total) * 100) : 0;
  const finished = snapshot.status !== "ACTIVE";

  const handleSubmit = useCallback(async () => {
    if (selected === null || !current) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/mastery-path/adaptive-test/${testId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: current.questionId,
          optionIndex: selected,
        }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `Server returned ${res.status}`);
      }
      const result = (await res.json()) as AnswerResult;
      setFeedback(result);

      // Briefly show feedback, then advance.
      window.setTimeout(() => {
        setFeedback(null);
        setSelected(null);
        setSubmitting(false);
        if (result.finished) {
          // Refresh snapshot from server for the final view.
          startTransition(async () => {
            const r = await fetch(
              `/api/mastery-path/adaptive-test/${testId}`,
              { cache: "no-store" },
            );
            if (r.ok) {
              const updated = (await r.json()) as Snapshot;
              setSnapshot(updated);
              setCurrent(null);
            }
          });
        } else if (result.next) {
          setCurrent(result.next);
          setSnapshot((prev) => ({
            ...prev,
            abilityCurrent: result.abilityAfter,
            seCurrent: result.seAfter,
            itemsServed: [
              ...prev.itemsServed,
              {
                questionId: current.questionId,
                isCorrect: result.isCorrect,
                abilityBefore: prev.abilityCurrent,
                abilityAfter: result.abilityAfter,
                info: 0,
                irt: current.irt,
                servedAt: new Date().toISOString(),
                answeredAt: new Date().toISOString(),
              },
            ],
            estimatedRemaining: Math.max(0, prev.estimatedRemaining - 1),
          }));
        }
      }, FEEDBACK_DELAY_MS);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      setSubmitting(false);
    }
  }, [current, selected, testId]);

  const handleAbort = useCallback(async () => {
    if (!confirm("Stop this adaptive check? Your progress will be saved.")) return;
    try {
      await fetch(`/api/mastery-path/adaptive-test/${testId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "abort" }),
      });
    } finally {
      router.push(exitHref);
    }
  }, [exitHref, router, testId]);

  if (finished) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Card className="space-y-3 p-6">
          <h2 className="text-xl font-semibold">
            Adaptive check {snapshot.status === "ABORTED" ? "stopped" : "complete"}
          </h2>
          <FinalReport snapshot={snapshot} />
          <div className="pt-2">
            <Button onClick={() => router.push(exitHref)}>Back to course</Button>
          </div>
        </Card>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card className="space-y-2 p-6 text-center">
          <h2 className="text-lg font-semibold">No questions available</h2>
          <p className="text-sm text-muted-foreground">
            We couldn&apos;t bracket your ability with the current bank. Try
            again after the question bank grows.
          </p>
          <div className="pt-2">
            <Button onClick={() => router.push(exitHref)}>Back to course</Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Question {serveCount + 1}
            {snapshot.estimatedRemaining > 0
              ? ` of ~${serveCount + snapshot.estimatedRemaining}`
              : ""}
          </span>
          <span>SE {snapshot.seCurrent.toFixed(2)}</span>
        </div>
        <Progress value={progressPct} />
      </div>

      <Card className="space-y-4 p-6">
        <p className="whitespace-pre-wrap text-base">{current.prompt}</p>
        <div className="space-y-2">
          {current.options.map((opt, idx) => {
            const isSelected = selected === idx;
            const showFeedback = feedback !== null;
            const isCorrectChoice =
              showFeedback && feedback?.isCorrect && isSelected;
            const isWrongChoice =
              showFeedback && !feedback?.isCorrect && isSelected;
            return (
              <button
                key={idx}
                type="button"
                disabled={submitting || feedback !== null}
                onClick={() => setSelected(idx)}
                className={[
                  "w-full rounded-md border px-4 py-3 text-left transition",
                  isSelected
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted",
                  isCorrectChoice
                    ? "border-emerald-500 bg-emerald-50"
                    : "",
                  isWrongChoice ? "border-rose-500 bg-rose-50" : "",
                  submitting || feedback !== null
                    ? "cursor-not-allowed opacity-90"
                    : "cursor-pointer",
                ].join(" ")}
              >
                <span className="mr-3 inline-block w-5 font-mono text-sm text-muted-foreground">
                  {String.fromCharCode(65 + idx)}.
                </span>
                {opt}
              </button>
            );
          })}
        </div>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <div className="flex items-center justify-between pt-2">
          <Button variant="ghost" onClick={handleAbort} disabled={submitting}>
            Stop early
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={selected === null || submitting || isPending}
          >
            {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Submit
          </Button>
        </div>
      </Card>
    </div>
  );
}

function FinalReport({ snapshot }: { snapshot: Snapshot }) {
  const pKnown = 1 / (1 + Math.exp(-snapshot.abilityCurrent));
  const pct = Math.round(pKnown * 100);
  const correct = snapshot.itemsServed.filter((i) => i.isCorrect).length;
  return (
    <div className="space-y-2 text-sm">
      <p>
        Items served: <span className="font-medium">{snapshot.itemsServed.length}</span>
        {snapshot.itemsServed.length > 0 && (
          <>
            {" "}— {correct} correct, {snapshot.itemsServed.length - correct} wrong.
          </>
        )}
      </p>
      <p>
        Ability θ̂:{" "}
        <span className="font-medium">{snapshot.abilityCurrent.toFixed(2)}</span>{" "}
        ± {snapshot.seCurrent.toFixed(2)} (logit)
      </p>
      <p>
        That&apos;s about{" "}
        <span className="font-medium">{pct}%</span> chance you&apos;d answer the
        average bank item correctly.
      </p>
    </div>
  );
}
