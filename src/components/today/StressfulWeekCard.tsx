"use client";

import { useEffect, useState } from "react";
import { Calendar, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * StressfulWeekCard — Phase 24 (Pillar 10) P-stress/1.
 *
 * Calm proactive card shown on /today when ≥3 graded deadlines fall
 * in the next 3 days. Plan §4.10:
 *   "Heavy week. Want me to plan around it?" Tap → Strategist
 *   re-paces all sessions, never adds more.
 *
 * This first slice ships the detection + a calm acknowledgment.
 * The Strategist re-pacing action lands in a follow-on; for now the
 * card lists what's coming so the student can mentally pre-plan.
 */

type Deadline = {
  keyDateId: string;
  title: string;
  type: string;
  date: string;
  courseTitle: string;
};

type Status =
  | { hasStress: false }
  | {
      hasStress: true;
      windowDays: number;
      deadlines: Deadline[];
    };

type StatusResponse = { status: Status };

export function StressfulWeekCard({ courseId }: { courseId?: string } = {}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [pacePending, setPacePending] = useState(false);
  const [pacedThrough, setPacedThrough] = useState<string | null>(null);
  const [paceError, setPaceError] = useState(false);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const url = courseId
          ? `/api/student/stressful-week?courseId=${encodeURIComponent(courseId)}`
          : "/api/student/stressful-week";
        const res = await fetch(url);
        if (unmounted || !res.ok) return;
        const json = (await res.json()) as StatusResponse;
        if (unmounted) return;
        setStatus(json.status);
      } catch {
        // Swallow — calm proactive card is a nice-to-have.
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [courseId]);

  // Read existing lightSessionsUntil so a returning student sees the
  // acknowledged state right away (no flicker through the un-paced UI).
  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch("/api/user/preferences");
        if (unmounted || !res.ok) return;
        const json = (await res.json()) as { lightSessionsUntil?: string | null };
        if (unmounted) return;
        const iso = json.lightSessionsUntil ?? null;
        if (iso && new Date(iso).getTime() > Date.now()) {
          setPacedThrough(iso);
        }
      } catch {
        // Silent — falling back to un-paced UI is fine.
      }
    })();
    return () => {
      unmounted = true;
    };
  }, []);

  async function repace(throughIso: string) {
    if (pacePending) return;
    setPacePending(true);
    setPaceError(false);
    try {
      const res = await fetch("/api/user/preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lightSessionsUntil: throughIso }),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      setPacedThrough(throughIso);
    } catch {
      setPaceError(true);
    } finally {
      setPacePending(false);
    }
  }

  if (!status || !status.hasStress) return null;

  return (
    <section
      className={cn(
        "mb-6 rounded-card border border-amber-500/40 bg-amber-500/5",
        "px-4 py-3 sm:px-5 sm:py-4",
      )}
      data-testid="stressful-week-card"
    >
      <div className="flex items-start gap-3">
        <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />
        <div className="flex-1">
          <p className="text-sm font-semibold text-ink">
            Heavy {status.windowDays}-day window ahead.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            {status.deadlines.length} graded items between now and{" "}
            {formatShortDate(
              status.deadlines[status.deadlines.length - 1].date,
            )}
            . Front-load the reviews; we'll keep sessions short the rest of the week.
          </p>
          <ul className="mt-2 space-y-1">
            {status.deadlines.slice(0, 4).map((d) => (
              <li
                key={d.keyDateId}
                className="text-[11px] tabular-nums text-ink-subtle"
              >
                <span className="font-semibold text-ink-muted">
                  {formatShortDate(d.date)}
                </span>{" "}
                — {d.title}{" "}
                <span className="text-ink-subtle">· {d.courseTitle}</span>
              </li>
            ))}
            {status.deadlines.length > 4 ? (
              <li className="text-[11px] text-ink-subtle">
                +{status.deadlines.length - 4} more
              </li>
            ) : null}
          </ul>
          {pacedThrough ? (
            <p
              className="mt-3 text-[11px] font-semibold text-ink-muted"
              data-testid="stressful-week-paced"
            >
              ✓ Sessions kept short through{" "}
              {formatShortDate(pacedThrough)}.
            </p>
          ) : (
            <button
              type="button"
              onClick={() =>
                void repace(
                  status.deadlines[status.deadlines.length - 1].date,
                )
              }
              disabled={pacePending}
              className={cn(
                "mt-3 inline-flex items-center gap-1.5 rounded-pill bg-amber-700 px-3 py-1.5 text-[11px] font-bold text-white",
                "shadow-[var(--depth-1)] transition-colors hover:bg-amber-800",
                "disabled:cursor-not-allowed disabled:opacity-60",
              )}
              data-testid="stressful-week-repace"
            >
              {pacePending ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                  Setting…
                </>
              ) : (
                "Keep sessions short this week"
              )}
            </button>
          )}
          {paceError ? (
            <p
              className="mt-2 text-[11px] text-amber-700 dark:text-amber-300"
              role="alert"
              data-testid="stressful-week-error"
            >
              Couldn&apos;t set the re-pace. Try again in a moment.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
