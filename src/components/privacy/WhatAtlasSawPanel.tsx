"use client";

import { useQuery } from "@tanstack/react-query";
import { Eye, Brain, BookOpen, Sparkles, Trash2, Loader2 } from "lucide-react";
import { formatRelative } from "@/lib/i18n/format";

/**
 * UX Wave 6 — "What Atlas saw" panel.
 *
 * Shows the most recent ~30 LearningEvent + AgentMemory rows attached
 * to the user with a one-line "what was observed" summary and a
 * redact CTA. Read-only here; the redact action POSTs to the existing
 * memory delete + a new event-redact endpoint (the latter is a UI
 * stub for this wave).
 */

interface WhatAtlasSawRow {
  id: string;
  source: "learning-event" | "agent-memory";
  kind: string;
  summary: string;
  createdAt: string;
}

export function WhatAtlasSawPanel() {
  const { data, isLoading, refetch } = useQuery<{ rows: WhatAtlasSawRow[] }>({
    queryKey: ["what-atlas-saw"],
    queryFn: async () => {
      const res = await fetch("/api/student/privacy/what-atlas-saw");
      if (!res.ok) {
        return { rows: [] };
      }
      return res.json();
    },
    staleTime: 30_000,
  });

  if (isLoading) {
    return (
      <section className="rounded-pebble border border-border bg-surface-elevated p-5 flex items-center gap-3 text-sm text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin" />
        Looking back over what Atlas observed…
      </section>
    );
  }

  const rows = data?.rows ?? [];

  return (
    <section className="rounded-pebble border border-border bg-surface-elevated p-5">
      <div className="flex items-center gap-2">
        <Eye className="h-4 w-4 text-thinking" />
        <h3 className="text-base font-bold text-ink-strong">
          What Atlas saw recently
        </h3>
      </div>
      <p className="mt-1 text-sm text-ink-muted">
        The last thirty things Atlas observed. Tap any row to redact it.
      </p>
      <ul className="mt-4 space-y-2">
        {rows.length === 0 && (
          <li className="rounded-tile border border-dashed border-border bg-surface-canvas px-4 py-6 text-center text-sm text-ink-muted">
            Nothing yet — Atlas hasn&apos;t observed anything.
          </li>
        )}
        {rows.map((row) => (
          <li
            key={`${row.source}:${row.id}`}
            className="flex items-start justify-between gap-3 rounded-tile border border-border bg-surface-canvas px-4 py-3"
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <KindIcon source={row.source} kind={row.kind} />
              <div className="min-w-0">
                <p className="text-sm text-ink-strong line-clamp-2">{row.summary}</p>
                <p className="text-[11px] text-ink-muted mt-0.5">
                  {row.kind.replace(/_/g, " ").toLowerCase()} ·{" "}
                  {formatRelative(row.createdAt)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await fetch("/api/student/privacy/redact", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ source: row.source, id: row.id }),
                });
                refetch();
              }}
              className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-destructive transition-colors"
            >
              <Trash2 className="h-3 w-3" /> Redact
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function KindIcon({
  source,
  kind,
}: {
  source: WhatAtlasSawRow["source"];
  kind: string;
}) {
  if (source === "agent-memory") {
    return <Brain className="h-4 w-4 mt-0.5 text-thinking shrink-0" />;
  }
  if (kind.toLowerCase().includes("session") || kind.toLowerCase().includes("answer")) {
    return <BookOpen className="h-4 w-4 mt-0.5 text-progress shrink-0" />;
  }
  return <Sparkles className="h-4 w-4 mt-0.5 text-momentum shrink-0" />;
}
