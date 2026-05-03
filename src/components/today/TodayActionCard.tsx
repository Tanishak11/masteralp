"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * TodayActionCard — Phase 17 P17/2 + P17/7.
 *
 * The "TODAY" surface beneath YesterdayCard. Surfaces the current
 * hero action from the most recently active course's path plan
 * (same source the `/path` page reads from). Keeps Today and Path
 * in sync without re-running the planner.
 *
 * P17/7: the dry "why" body is replaced with a Coach-voiced
 * forward-looking sentence from `/today-line` once it lands. The raw
 * summary stays as the immediate render and as the fallback if the
 * agent call fails.
 */

type TodayActionResponse =
  | { hasAction: false; paused?: boolean }
  | {
      hasAction: true;
      courseId: string;
      courseName: string;
      pathHref: string;
      action: {
        kind: "session" | "mission" | "review";
        title: string;
        summary: string;
        estimatedMinutes: number;
        confidencePct: number | null;
      };
    };

type TodayLineResponse =
  | { hasLine: false }
  | { hasLine: true; line: string; courseId: string };

export function TodayActionCard({ courseId }: { courseId?: string } = {}) {
  const [data, setData] = useState<TodayActionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [coachLine, setCoachLine] = useState<string | null>(null);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const url = courseId
          ? `/api/student/today-action?courseId=${encodeURIComponent(courseId)}`
          : "/api/student/today-action";
        const res = await fetch(url);
        if (unmounted) return;
        if (!res.ok) {
          setLoading(false);
          return;
        }
        const json = (await res.json()) as TodayActionResponse;
        if (unmounted) return;
        setData(json);
      } catch {
        // swallowed — falls through to loaded-but-no-data branch
      } finally {
        if (!unmounted) setLoading(false);
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [courseId]);

  useEffect(() => {
    if (!data || !data.hasAction) return;
    if (!data.action.summary) return;
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch("/api/student/today-line", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            courseId: data.courseId,
            courseName: data.courseName,
            actionTitle: data.action.title,
            rawWhy: data.action.summary,
            estimatedMinutes: data.action.estimatedMinutes,
            confidencePct:
              typeof data.action.confidencePct === "number"
                ? Math.round(data.action.confidencePct)
                : null,
          }),
        });
        if (unmounted || !res.ok) return;
        const json = (await res.json()) as TodayLineResponse;
        if (unmounted || !json.hasLine) return;
        if (json.courseId !== data.courseId) return;
        setCoachLine(json.line);
      } catch {
        // fall back to raw summary already on screen
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [data]);

  if (loading) {
    return (
      <Card>
        <Eyebrow>Today</Eyebrow>
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Lining up your next session…
        </div>
      </Card>
    );
  }

  if (!data || !data.hasAction) {
    // Pillar 10 — when the student is paused via /coach > settings,
    // the API short-circuits and ReengagementBanner already says
    // "Atlas is paused" at the top of the page. Suppressing the
    // hero entirely here keeps the page calm + on-brand for the
    // pause promise (no nudges).
    if (data && "paused" in data && data.paused) {
      return null;
    }
    return (
      <Card>
        <Eyebrow>Today</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          Nothing queued. Pick a course on{" "}
          <Link
            href="/student/dashboard"
            className="font-semibold text-ink underline"
          >
            your dashboard
          </Link>{" "}
          to start.
        </p>
      </Card>
    );
  }

  const { action, courseName, pathHref } = data;
  const body = coachLine ?? action.summary;

  return (
    <Card>
      <Eyebrow>Today</Eyebrow>
      <h2 className="mb-2 text-[var(--type-h2)] font-semibold leading-tight tracking-tight text-ink">
        {action.title}
      </h2>
      {body ? (
        <p className="text-sm leading-relaxed text-ink-muted">{body}</p>
      ) : null}
      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-[11px] text-ink-subtle">
          {action.estimatedMinutes} min · {courseName}
          {action.confidencePct !== null
            ? ` · ${Math.round(action.confidencePct)}% confidence`
            : ""}
        </p>
        <Link
          href={pathHref}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-pill",
            "bg-momentum px-4 py-2 text-xs font-bold text-white",
            "shadow-[var(--depth-1)]",
            "transition-all duration-150 ease-snap hover:bg-momentum-deep",
          )}
        >
          Start
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </Card>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <section
      className={cn(
        "rounded-card border border-border bg-card",
        "px-5 py-5 sm:px-6 sm:py-6",
      )}
      data-testid="today-action-card"
    >
      {children}
    </section>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
      {children}
    </p>
  );
}
