"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface QuestionBankOption {
  id: string;
  label: string;
  empty: boolean;
}

interface Props {
  courseId: string;
  questionBanks: QuestionBankOption[];
  conceptCount: number;
}

/**
 * Phase 17 — publish form for a single course → marketplace listing.
 *
 * Lives on /professor/courses/[courseId]/marketplace. Posts to the
 * publish API; on success redirects to the listing detail page.
 */
export function PublishForm({ courseId, questionBanks, conceptCount }: Props) {
  const router = useRouter();
  const [kind, setKind] = useState<"QUESTION_BANK" | "CONCEPT_GRAPH">(
    questionBanks.length > 0 ? "QUESTION_BANK" : "CONCEPT_GRAPH",
  );
  const [questionBankId, setQuestionBankId] = useState(
    questionBanks[0]?.id ?? "",
  );
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cantPublish =
    kind === "QUESTION_BANK"
      ? !questionBankId ||
        questionBanks.find((b) => b.id === questionBankId)?.empty
      : conceptCount === 0;

  async function publish() {
    if (cantPublish || !title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/professor/courses/${courseId}/marketplace/publish`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind,
            questionBankId: kind === "QUESTION_BANK" ? questionBankId : undefined,
            title: title.trim(),
            description: description.trim() || undefined,
            tags: tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean)
              .slice(0, 10),
          }),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { result: { listingId: string } };
      router.push(`/marketplace/${data.result.listingId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <p className="text-sm font-semibold">Publish a new listing</p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <label className="flex flex-col gap-1">
          <span className="text-muted-foreground">Kind</span>
          <select
            value={kind}
            onChange={(e) =>
              setKind(e.target.value as "QUESTION_BANK" | "CONCEPT_GRAPH")
            }
            className="px-3 py-2 border border-border rounded-md bg-background"
          >
            <option value="QUESTION_BANK">Question bank</option>
            <option value="CONCEPT_GRAPH">Concept graph</option>
          </select>
        </label>
        {kind === "QUESTION_BANK" ? (
          <label className="flex flex-col gap-1">
            <span className="text-muted-foreground">Source question bank</span>
            <select
              value={questionBankId}
              onChange={(e) => setQuestionBankId(e.target.value)}
              className="px-3 py-2 border border-border rounded-md bg-background"
            >
              {questionBanks.length === 0 ? (
                <option value="">No banks in this course</option>
              ) : (
                questionBanks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))
              )}
            </select>
          </label>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground">Source concept graph</span>
            <span className="px-3 py-2 border border-border/40 rounded-md bg-muted/40">
              {conceptCount} concept{conceptCount === 1 ? "" : "s"} in this course
            </span>
          </div>
        )}
      </div>

      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">Title</span>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. CS 47 Spring 2026 question bank"
          className="px-3 py-2 border border-border rounded-md bg-background"
          maxLength={200}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">Description (optional)</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          placeholder="What's the audience? Any caveats? Link to syllabus?"
          className="px-3 py-2 border border-border rounded-md bg-background"
          maxLength={2000}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">Tags (comma-separated, ≤10)</span>
        <input
          type="text"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="cs, intro-programming, java"
          className="px-3 py-2 border border-border rounded-md bg-background"
        />
      </label>

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}
      {cantPublish ? (
        <p className="text-[11px] text-muted-foreground">
          {kind === "QUESTION_BANK"
            ? "Pick a question bank with at least one question."
            : "Add at least one concept to this course before publishing a graph."}
        </p>
      ) : null}

      <button
        type="button"
        onClick={publish}
        disabled={busy || cantPublish || !title.trim()}
        className="px-4 py-2 text-sm font-semibold rounded-md bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity"
      >
        {busy ? "Publishing…" : "Publish to marketplace"}
      </button>
    </div>
  );
}
