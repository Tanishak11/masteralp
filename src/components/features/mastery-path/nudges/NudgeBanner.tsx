"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Bell, Sparkles, X } from "lucide-react";
import type { InboxNudge } from "@/lib/services/nudges";

/**
 * Phase 6 — Atlas Pings banner.
 *
 * Renders ONE high-urgency nudge at the top of Today. Polls the inbox
 * on mount + every 5 min so newly-generated nudges (from the nightly
 * cron or the in-flow Director hook) appear without a manual reload.
 *
 * Surfaces:
 *   - dismiss (X) — POST /[id]/dismiss
 *   - "Start" — POST /[id]/act, then page reload to pick up the action
 *
 * Renders nothing when no urgent nudges exist (graceful empty state).
 */

interface Props {
  courseId: string;
}

const POLL_MS = 5 * 60 * 1000;

export function NudgeBanner({ courseId }: Props) {
  const [nudge, setNudge] = useState<InboxNudge | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fetchInbox = async () => {
      try {
        const res = await fetch(
          `/api/mastery-path/nudges?courseId=${encodeURIComponent(courseId)}`,
        );
        if (!res.ok) return;
        const j = (await res.json()) as { inbox: InboxNudge[] };
        if (cancelled) return;
        // Show the highest-urgency, most-recent unread item.
        const top =
          j.inbox.find((n) => n.urgency === "HIGH") ??
          j.inbox.find((n) => n.urgency === "MED") ??
          null;
        setNudge(top);
      } catch {
        /* ignore — network hiccup, try again next poll */
      }
    };
    void fetchInbox();
    const t = setInterval(fetchInbox, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [courseId]);

  if (!nudge || hidden) return null;
  // Only HIGH-urgency nudges become a banner. MED + LOW live in the inbox.
  if (nudge.urgency !== "HIGH") return null;

  const onDismiss = async () => {
    setHidden(true);
    try {
      await fetch(`/api/mastery-path/nudges/${nudge.id}/dismiss`, {
        method: "POST",
      });
    } catch {
      /* swallow — UI already hidden, server will reconcile */
    }
  };

  // iconForKind returns one of three stable lucide imports (Sparkles,
  // AlertTriangle, Bell) — module-level component references, not
  // newly-created components. The static-components rule misfires.
  // eslint-disable-next-line react-hooks/static-components
  const Icon = iconForKind(nudge.kind);
  const tone =
    nudge.kind === "WIN_CELEBRATION"
      ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"
      : nudge.kind === "DEADLINE_PRESSURE"
        ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
        : "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100";

  const headline =
    "headline" in nudge.payload && typeof nudge.payload.headline === "string"
      ? nudge.payload.headline
      : "Atlas has a suggestion";
  const body =
    "body" in nudge.payload && typeof nudge.payload.body === "string"
      ? nudge.payload.body
      : "";

  return (
    <section
      role="status"
      aria-live="polite"
      data-testid="nudge-banner"
      data-kind={nudge.kind}
      className={`flex items-start gap-3 rounded-2xl border p-4 shadow-sm ${tone}`}
    >
      {/* See iconForKind comment above — Icon is one of three stable
          lucide imports, not a freshly-created component. */}
      {/* eslint-disable-next-line react-hooks/static-components */}
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-tight">{headline}</p>
        {body && <p className="mt-1 text-sm leading-snug">{body}</p>}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss"
        className="size-7 shrink-0 rounded-md p-1 hover:bg-black/5 dark:hover:bg-white/10"
      >
        <X className="size-5" aria-hidden />
      </button>
    </section>
  );
}

function iconForKind(kind: InboxNudge["kind"]) {
  switch (kind) {
    case "WIN_CELEBRATION":
      return Sparkles;
    case "DEADLINE_PRESSURE":
      return AlertTriangle;
    default:
      return Bell;
  }
}
