"use client";

import { useMemo, useState } from "react";
import { MemoryFilters, type MemoryFilter } from "./MemoryFilters";
import { MemoryEntryCard, type MemoryEntry } from "./MemoryEntryCard";
import { EmptyState } from "@/components/layout/empty-state";

/**
 * UX Wave 2 — client wrapper around the Memory entry list.
 *
 * Owns filter + search state; renders MemoryEntryCard per matching row.
 * The actual mutations (edit / delete / provenance / forget-all) live
 * in MemoryEntryCard and ForgetEverythingDialog and trigger router
 * refreshes that re-fetch the parent server component.
 */
export function MemoryListClient({ initialEntries }: { initialEntries: MemoryEntry[] }) {
  const [filter, setFilter] = useState<MemoryFilter>("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(() => {
    const c: Partial<Record<MemoryFilter, number>> = { all: initialEntries.length };
    for (const e of initialEntries) c[e.type] = (c[e.type] ?? 0) + 1;
    return c;
  }, [initialEntries]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialEntries.filter((e) => {
      if (filter !== "all" && e.type !== filter) return false;
      if (q.length > 0 && !e.content.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [initialEntries, filter, query]);

  return (
    <div className="space-y-5">
      <MemoryFilters
        filter={filter}
        onFilterChange={setFilter}
        query={query}
        onQueryChange={setQuery}
        counts={counts}
      />
      {visible.length === 0 ? (
        <EmptyState
          mascot="lost"
          title="No memories match"
          description={query ? `Try a different search term or clear the filter.` : `Atlas hasn't written any ${filter === "all" ? "" : filter.toLowerCase()} memories yet.`}
          bordered
          compact
        />
      ) : (
        <div className="space-y-3">
          {visible.map((entry) => (
            <MemoryEntryCard key={entry.id} entry={entry} />
          ))}
        </div>
      )}
    </div>
  );
}
