"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Radio,
} from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * LectureCompanion — Phase 18 P18/1.
 *
 * The during-lecture surface. Three single-tap controls write
 * timestamped events to the LectureMoment table:
 *   - CONFUSED   — "I'm lost right now"
 *   - CLICKED    — "this just made sense"
 *   - BOOKMARKED — "come back to this later"
 *
 * Calm, one-handed portrait UI. No transcript correlation in the MVP —
 * Lecture Copilot does that on the post-lecture batch when the student
 * hits the consolidation session in P18 follow-on.
 */

type Lesson = {
  id: string;
  title: string;
  kind: string;
  scheduledAt: string | null;
  courseId: string;
  courseTitle: string;
};

type MomentType = "CONFUSED" | "CLICKED" | "BOOKMARKED";

type LogState = {
  type: MomentType;
  timestampMs: number;
  at: number; // wall clock for the toast fade
};

const TOAST_MS = 2_400;

export function LectureCompanion({ lesson }: { lesson: Lesson }) {
  const startMs = useMemo(() => {
    if (!lesson.scheduledAt) return Date.now();
    const t = new Date(lesson.scheduledAt).getTime();
    return Number.isFinite(t) ? t : Date.now();
  }, [lesson.scheduledAt]);

  const [pending, setPending] = useState<MomentType | null>(null);
  const [lastLog, setLastLog] = useState<LogState | null>(null);
  const [counts, setCounts] = useState<Record<MomentType, number>>({
    CONFUSED: 0,
    CLICKED: 0,
    BOOKMARKED: 0,
  });

  // Auto-clear the toast after a few seconds.
  useEffect(() => {
    if (!lastLog) return;
    const t = setTimeout(() => {
      setLastLog((cur) => (cur && cur.at === lastLog.at ? null : cur));
    }, TOAST_MS);
    return () => clearTimeout(t);
  }, [lastLog]);

  async function logMoment(type: MomentType) {
    if (pending) return;
    setPending(type);
    const elapsed = Math.max(0, Date.now() - startMs);
    const timestampMs = Math.min(elapsed, 24 * 60 * 60 * 1000 - 1);
    try {
      const res = await fetch("/api/student/lecture-moment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          lectureId: lesson.id,
          type,
          timestampMs,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setCounts((c) => ({ ...c, [type]: c[type] + 1 }));
      setLastLog({ type, timestampMs, at: Date.now() });
    } catch {
      // Quiet failure — the student keeps tapping; we'll surface
      // any sync issue on the post-lecture screen in P18 2/N.
    } finally {
      setPending(null);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col px-5 py-8 sm:px-6 sm:py-10">
      <header className="mb-8">
        <p className="mb-3 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-momentum">
          <Radio className="h-3 w-3" aria-hidden /> Atlas is listening with you
        </p>
        <h1 className="text-[var(--type-h1)] font-semibold leading-tight tracking-tight text-ink">
          {lesson.title}
        </h1>
        <p className="mt-1 text-xs text-ink-muted">
          {lesson.courseTitle}
          {lesson.scheduledAt
            ? ` · ${formatStart(lesson.scheduledAt)}`
            : ""}
        </p>
      </header>

      <section className="space-y-3" data-testid="moment-buttons">
        <MomentButton
          icon={<HelpCircle className="h-5 w-5" aria-hidden />}
          label="I'm confused"
          hint="Atlas circles back to this in your next session."
          tone="confused"
          count={counts.CONFUSED}
          pending={pending === "CONFUSED"}
          onClick={() => logMoment("CONFUSED")}
        />
        <MomentButton
          icon={<CheckCircle2 className="h-5 w-5" aria-hidden />}
          label="Just clicked"
          hint="Atlas turns this into a retrieval check after class."
          tone="clicked"
          count={counts.CLICKED}
          pending={pending === "CLICKED"}
          onClick={() => logMoment("CLICKED")}
        />
        <MomentButton
          icon={<Bookmark className="h-5 w-5" aria-hidden />}
          label="Bookmark this"
          hint="Comes back to your Notebook + tomorrow's plan."
          tone="bookmarked"
          count={counts.BOOKMARKED}
          pending={pending === "BOOKMARKED"}
          onClick={() => logMoment("BOOKMARKED")}
        />
      </section>

      <footer className="mt-10 rounded-card border border-border bg-card px-5 py-5 sm:px-6 sm:py-6">
        <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          After class
        </p>
        <ol className="space-y-1.5 text-sm leading-relaxed text-ink-muted">
          <li>1. The 90-second recap.</li>
          <li>2. A 2-question check.</li>
          <li>3. A line saved to your Notebook.</li>
        </ol>
        <Link
          href={`/student/lecture/${lesson.id}/consolidation`}
          className={cn(
            "mt-4 inline-flex items-center gap-1.5 text-xs font-semibold",
            "text-momentum hover:text-momentum-deep",
          )}
          data-testid="consolidation-link"
        >
          Wrap it up <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </footer>

      {lastLog ? (
        <div
          className={cn(
            "fixed bottom-6 left-1/2 -translate-x-1/2",
            "rounded-pill border border-border bg-card",
            "px-4 py-2 text-xs font-semibold text-ink shadow-[var(--depth-1)]",
          )}
          role="status"
          data-testid="moment-toast"
        >
          {toastCopy(lastLog)}
        </div>
      ) : null}
    </main>
  );
}

function MomentButton({
  icon,
  label,
  hint,
  tone,
  count,
  pending,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  tone: "confused" | "clicked" | "bookmarked";
  count: number;
  pending: boolean;
  onClick: () => void;
}) {
  const toneClass =
    tone === "confused"
      ? "border-amber-500/40 bg-amber-500/5 hover:bg-amber-500/10"
      : tone === "clicked"
        ? "border-emerald-500/40 bg-emerald-500/5 hover:bg-emerald-500/10"
        : "border-violet-500/40 bg-violet-500/5 hover:bg-violet-500/10";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      className={cn(
        "group flex w-full items-center gap-4 rounded-card border",
        "px-5 py-4 text-left transition-colors",
        "disabled:cursor-wait disabled:opacity-60",
        toneClass,
      )}
      data-tone={tone}
    >
      <span className="shrink-0 text-ink">{icon}</span>
      <span className="flex-1">
        <span className="block text-sm font-semibold text-ink">{label}</span>
        <span className="block text-xs text-ink-muted">{hint}</span>
      </span>
      <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-muted">
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : count > 0 ? (
          `×${count}`
        ) : null}
      </span>
    </button>
  );
}

function toastCopy(s: LogState): string {
  const mins = Math.floor(s.timestampMs / 60_000);
  const secs = Math.floor((s.timestampMs % 60_000) / 1000);
  const stamp = `${mins}:${secs.toString().padStart(2, "0")}`;
  if (s.type === "CONFUSED") return `Saved confusion · ${stamp}`;
  if (s.type === "CLICKED") return `Saved click · ${stamp}`;
  return `Saved bookmark · ${stamp}`;
}

function formatStart(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}
