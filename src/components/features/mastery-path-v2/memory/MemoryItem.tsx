"use client";

import { useState } from "react";
import { Pencil, Trash2, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type Entry = {
  id: string;
  type: "MISCONCEPTION" | "PREFERENCE" | "GOAL" | "FACT" | "BEHAVIOR";
  content: string;
  source: string;
  confidence: number;
  updatedAt: string;
};

const TYPE_TONE: Record<Entry["type"], string> = {
  MISCONCEPTION: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
  PREFERENCE: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200",
  GOAL: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  FACT: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
  BEHAVIOR: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
};

interface Props {
  entry: Entry;
  onEdit: (id: string, content: string) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
}

export function MemoryItem({ entry, onEdit, onDelete }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(entry.content);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (draft.trim() === entry.content || draft.trim().length < 3) {
      setEditing(false);
      setDraft(entry.content);
      return;
    }
    setBusy(true);
    const ok = await onEdit(entry.id, draft.trim());
    setBusy(false);
    if (ok) setEditing(false);
  }

  async function remove() {
    if (!confirm("Delete this memory?")) return;
    setBusy(true);
    await onDelete(entry.id);
  }

  return (
    <li className="rounded-xl border bg-card p-3 text-sm shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1">
          <div className="mb-1.5 flex items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${TYPE_TONE[entry.type]}`}>
              {entry.type.toLowerCase()}
            </span>
            <span className="text-[11px] text-muted-foreground">
              {entry.source} · {Math.round(entry.confidence * 100)}%
            </span>
          </div>
          {editing ? (
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value.slice(0, 280))}
              rows={2}
              autoFocus
              className="w-full rounded-md border bg-background px-2 py-1.5 text-sm"
            />
          ) : (
            <p className="leading-snug">{entry.content}</p>
          )}
        </div>
        <div className="flex shrink-0 gap-1">
          {editing ? (
            <>
              <Button size="icon" variant="ghost" onClick={save} disabled={busy} className="h-7 w-7">
                <Check className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => {
                  setEditing(false);
                  setDraft(entry.content);
                }}
                disabled={busy}
                className="h-7 w-7"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : (
            <>
              <Button size="icon" variant="ghost" onClick={() => setEditing(true)} className="h-7 w-7">
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={remove}
                disabled={busy}
                className="h-7 w-7 text-rose-600 hover:text-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}
