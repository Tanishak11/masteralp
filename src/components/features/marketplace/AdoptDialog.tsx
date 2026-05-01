"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface Props {
  listingId: string;
  listingKind: "QUESTION_BANK" | "CONCEPT_GRAPH";
  listingTitle: string;
  courses: Array<{ id: string; label: string }>;
}

/**
 * Phase 17 — adoption confirmation flow.
 *
 * Picks a target course from the user's list, POSTs to the adopt API,
 * then routes the user to the new content (a new question bank for
 * QUESTION_BANK, the taxonomy editor for CONCEPT_GRAPH).
 */
export function AdoptDialog({ listingId, listingKind, courses }: Props) {
  const [selected, setSelected] = useState(courses[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const noCourses = courses.length === 0;

  async function adopt() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/professor/marketplace/listings/${listingId}/adopt`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ adoptingCourseId: selected }),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        result: {
          alreadyAdopted: boolean;
          questionsCopied: number;
          conceptsRemapped: number;
          conceptsCreated: number;
          newQuestionBankId: string | null;
        };
      };
      const target =
        listingKind === "QUESTION_BANK" && data.result.newQuestionBankId
          ? `/professor/courses/${selected}/assessments`
          : `/professor/courses/${selected}/taxonomy`;
      router.push(target);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div>
        <p className="text-sm font-semibold">Adopt into one of your courses</p>
        <p className="text-xs text-muted-foreground mt-1">
          A clone of the published payload will be created in the chosen
          course. Concepts are re-keyed to your course&rsquo;s existing
          taxonomy by name (find-or-create).
        </p>
      </div>

      {noCourses ? (
        <p className="text-xs text-muted-foreground">
          You don&rsquo;t own any courses yet. Create one before adopting.
        </p>
      ) : (
        <>
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            disabled={busy}
            className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background disabled:opacity-50"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          {error ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          ) : null}
          <button
            type="button"
            onClick={adopt}
            disabled={busy || !selected}
            className="px-4 py-2 text-sm font-semibold rounded-md bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {busy ? "Adopting…" : "Adopt"}
          </button>
        </>
      )}
    </div>
  );
}
