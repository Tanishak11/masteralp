"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";

import { MemoryEmpty } from "./MemoryEmpty";
import { MemoryItem } from "./MemoryItem";
import {
  MemoryTypeFilter,
  type MemoryTypeFilterValue,
} from "./MemoryTypeFilter";

type MemoryEntry = {
  id: string;
  type: "MISCONCEPTION" | "PREFERENCE" | "GOAL" | "FACT" | "BEHAVIOR";
  content: string;
  source: string;
  confidence: number;
  courseId: string | null;
  updatedAt: string;
};

const TYPES = ["MISCONCEPTION", "PREFERENCE", "GOAL", "FACT", "BEHAVIOR"] as const;

export function MemoryPanel({
  initialEntries,
  courseId,
}: {
  initialEntries: MemoryEntry[];
  courseId: string;
}) {
  const [entries, setEntries] = useState(initialEntries);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ type: "FACT" as MemoryEntry["type"], content: "" });
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<MemoryTypeFilterValue>("ALL");

  const counts = useMemo(() => {
    const c: Partial<Record<MemoryTypeFilterValue, number>> = { ALL: entries.length };
    for (const e of entries) c[e.type] = (c[e.type] ?? 0) + 1;
    return c;
  }, [entries]);

  const visibleEntries = useMemo(
    () => (filter === "ALL" ? entries : entries.filter((e) => e.type === filter)),
    [entries, filter],
  );

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.content.trim() || draft.content.length < 3) return;
    setBusy(true);
    try {
      const res = await fetch("/api/mastery-path/memory", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: draft.type, content: draft.content.trim(), courseId }),
      });
      if (!res.ok) throw new Error("create failed");
      const { entry } = await res.json();
      setEntries((prev) => [entry, ...prev]);
      setDraft({ type: "FACT", content: "" });
      setAdding(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleEdit(id: string, content: string): Promise<boolean> {
    const res = await fetch(`/api/mastery-path/memory/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content }),
    });
    if (!res.ok) return false;
    const { entry } = await res.json();
    setEntries((prev) => prev.map((e) => (e.id === id ? entry : e)));
    return true;
  }

  async function handleDelete(id: string): Promise<boolean> {
    const snapshot = entries;
    setEntries((prev) => prev.filter((e) => e.id !== id));
    const res = await fetch(`/api/mastery-path/memory/${id}`, { method: "DELETE" });
    if (!res.ok) {
      setEntries(snapshot);
      return false;
    }
    return true;
  }

  async function handleBoost(id: string): Promise<boolean> {
    const res = await fetch(`/api/mastery-path/memory/${id}/boost`, {
      method: "POST",
    });
    if (!res.ok) return false;
    const { entry } = await res.json();
    setEntries((prev) => prev.map((e) => (e.id === id ? entry : e)));
    return true;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <MemoryTypeFilter value={filter} onChange={setFilter} counts={counts} />
        {!adding && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)} className="gap-1.5 self-start sm:self-auto">
            <Plus className="h-3.5 w-3.5" /> Add memory
          </Button>
        )}
      </div>

      {adding && (
        <form onSubmit={handleCreate} className="space-y-2 rounded-2xl border bg-card p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <select
              value={draft.type}
              onChange={(e) => setDraft({ ...draft, type: e.target.value as MemoryEntry["type"] })}
              className="rounded-md border bg-background px-2 py-1 text-xs"
            >
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.toLowerCase()}
                </option>
              ))}
            </select>
            <span className="text-xs text-muted-foreground">{draft.content.length}/280</span>
          </div>
          <textarea
            value={draft.content}
            onChange={(e) => setDraft({ ...draft, content: e.target.value.slice(0, 280) })}
            placeholder="One declarative fact Atlas should remember about you."
            rows={2}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" type="button" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button size="sm" type="submit" disabled={busy || draft.content.trim().length < 3}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      )}

      {visibleEntries.length === 0 && !adding ? (
        filter === "ALL" ? (
          <MemoryEmpty />
        ) : (
          <p className="rounded-xl border border-dashed bg-card/50 p-6 text-center text-sm text-muted-foreground">
            No {filter.toLowerCase()} entries yet.
          </p>
        )
      ) : (
        <ul className="space-y-2">
          {visibleEntries.map((e) => (
            <MemoryItem
              key={e.id}
              entry={e}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onBoost={handleBoost}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
