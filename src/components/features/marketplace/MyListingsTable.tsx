"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";

interface Listing {
  id: string;
  kind: "QUESTION_BANK" | "CONCEPT_GRAPH";
  title: string;
  publishedAt: string;
  isActive: boolean;
  adoptionCount: number;
}

interface Props {
  listings: Listing[];
}

/**
 * Phase 17 — table of marketplace listings published from THIS course.
 * Per-row "View" link + unpublish button (for active listings).
 */
export function MyListingsTable({ listings }: Props) {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const unpublish = useCallback(
    async (listingId: string) => {
      setPendingId(listingId);
      setError(null);
      try {
        const res = await fetch(
          `/api/professor/marketplace/listings/${listingId}/unpublish`,
          { method: "POST" },
        );
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(body.error ?? `HTTP ${res.status}`);
        }
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setPendingId(null);
      }
    },
    [router],
  );

  if (listings.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/20 p-6 text-center text-xs text-muted-foreground">
        No listings published from this course yet.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card divide-y divide-border">
      <p className="px-4 py-2 text-[11px] uppercase tracking-wide text-muted-foreground">
        Listings published from this course
      </p>
      {error ? (
        <div className="px-4 py-2 text-xs text-destructive bg-destructive/10">
          {error}
        </div>
      ) : null}
      {listings.map((l) => (
        <div
          key={l.id}
          className="flex items-center gap-3 px-4 py-2 text-xs"
        >
          <span className="px-1.5 py-0.5 text-[10px] font-medium uppercase rounded bg-muted text-foreground/80 shrink-0">
            {l.kind === "QUESTION_BANK" ? "QB" : "CG"}
          </span>
          <Link
            href={`/marketplace/${l.id}`}
            className="font-medium truncate flex-1 min-w-0 hover:underline"
          >
            {l.title}
          </Link>
          {!l.isActive ? (
            <span className="text-[10px] text-amber-600">unpublished</span>
          ) : null}
          <span className="text-muted-foreground tabular-nums w-20 text-right">
            {l.adoptionCount} adopt{l.adoptionCount === 1 ? "" : "s"}
          </span>
          {l.isActive ? (
            <button
              type="button"
              onClick={() => unpublish(l.id)}
              disabled={pendingId === l.id}
              className="px-2 py-1 text-[11px] rounded border border-border hover:bg-muted/40 disabled:opacity-50"
            >
              {pendingId === l.id ? "…" : "Unpublish"}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
