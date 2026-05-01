"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

interface Props {
  initialKind?: "QUESTION_BANK" | "CONCEPT_GRAPH";
  initialQ?: string;
  initialTag?: string;
}

/**
 * Phase 17 — marketplace browse filters.
 *
 * Updates the URL via shallow navigation; the server component on
 * /marketplace re-renders with the new query params on each change.
 */
export function MarketplaceFilters({ initialKind, initialQ, initialTag }: Props) {
  const router = useRouter();
  const sp = useSearchParams();
  const [kind, setKind] = useState<"" | "QUESTION_BANK" | "CONCEPT_GRAPH">(
    initialKind ?? "",
  );
  const [q, setQ] = useState(initialQ ?? "");
  const [tag] = useState(initialTag ?? "");

  const applyFilters = useCallback(
    (next: { kind?: string; q?: string; tag?: string }) => {
      const params = new URLSearchParams(sp.toString());
      if (next.kind) params.set("kind", next.kind);
      else params.delete("kind");
      if (next.q) params.set("q", next.q);
      else params.delete("q");
      if (next.tag) params.set("tag", next.tag);
      else params.delete("tag");
      router.replace(`/marketplace?${params.toString()}`);
    },
    [sp, router],
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={kind}
        onChange={(e) => {
          const v = e.target.value as "" | "QUESTION_BANK" | "CONCEPT_GRAPH";
          setKind(v);
          applyFilters({ kind: v, q, tag });
        }}
        className="px-3 py-2 text-xs border border-border rounded-md bg-background"
      >
        <option value="">All kinds</option>
        <option value="QUESTION_BANK">Question banks</option>
        <option value="CONCEPT_GRAPH">Concept graphs</option>
      </select>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          applyFilters({ kind, q, tag });
        }}
        className="flex-1 max-w-sm"
      >
        <input
          type="text"
          placeholder="Search title or description…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="w-full px-3 py-2 text-xs border border-border rounded-md bg-background"
        />
      </form>
      {tag ? (
        <button
          type="button"
          onClick={() => applyFilters({ kind, q, tag: "" })}
          className="px-2 py-1 text-[11px] rounded bg-muted hover:bg-muted/70"
        >
          tag: {tag} ✕
        </button>
      ) : null}
    </div>
  );
}
