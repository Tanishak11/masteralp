"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Flame, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * YesterdayCard — Phase 17 P17/1 + P17/4 + P17/5.
 *
 * Top-of-`/today` recap pulled from the student's most recent
 * COMPLETED session. Shows topic, time, accuracy, and a tap-through
 * link to the session detail. Cold-start ("no sessions yet")
 * degrades to a calm welcome line.
 *
 * P17/4: a streak chip ("◷ 12 day streak") sits next to the eyebrow
 * when the student has an active or just-broken streak.
 *
 * P17/5: the headline is now Coach-written via /yesterday-recap. The
 * heuristic `buildHeadline()` line stays as the immediate render and
 * as the fallback if the agent call fails.
 */

type StreakBlock = {
  current: number;
  state: "active" | "broken_today";
};

type YesterdayResponse =
  | { hadSession: false; streak: StreakBlock }
  | {
      hadSession: true;
      sessionId: string;
      topicName: string;
      courseId: string;
      totalQuestions: number;
      correctCount: number;
      accuracyPct: number;
      durationMs: number;
      completedAt: string | null;
      streak: StreakBlock;
    };

type RecapResponse =
  | { hasRecap: false }
  | { hasRecap: true; recap: string; sessionId: string };

export function YesterdayCard({ courseId }: { courseId?: string } = {}) {
  const [data, setData] = useState<YesterdayResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [coachRecap, setCoachRecap] = useState<string | null>(null);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const url = courseId
          ? `/api/student/yesterday?courseId=${encodeURIComponent(courseId)}`
          : "/api/student/yesterday";
        const res = await fetch(url);
        if (unmounted) return;
        if (!res.ok) {
          setLoading(false);
          return;
        }
        const json = (await res.json()) as YesterdayResponse;
        if (unmounted) return;
        setData(json);
      } catch {
        // swallowed — degraded state shows the welcome line
      } finally {
        if (!unmounted) setLoading(false);
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [courseId]);

  // Coach recap fetched in parallel; replaces the heuristic headline
  // when it arrives. Only kicked off once we know the user had a
  // session — otherwise the welcome line is correct already.
  useEffect(() => {
    if (!data || !data.hadSession) return;
    let unmounted = false;
    (async () => {
      try {
        const url = courseId
          ? `/api/student/yesterday-recap?courseId=${encodeURIComponent(courseId)}`
          : "/api/student/yesterday-recap";
        const res = await fetch(url);
        if (unmounted || !res.ok) return;
        const json = (await res.json()) as RecapResponse;
        if (unmounted || !json.hasRecap) return;
        if (json.sessionId !== data.sessionId) return;
        setCoachRecap(json.recap);
      } catch {
        // fall back to heuristic — already on screen
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [data, courseId]);

  if (loading) {
    return (
      <Card>
        <EyebrowRow eyebrow="Yesterday" streak={null} />
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Looking up your last session…
        </div>
      </Card>
    );
  }

  if (!data || !data.hadSession) {
    return (
      <Card>
        <EyebrowRow eyebrow="Welcome" streak={data?.streak ?? null} />
        <p className="text-sm leading-relaxed text-ink-muted">
          No completed sessions yet. Pick a course on{" "}
          <Link href="/student/dashboard" className="font-semibold text-ink underline">
            your dashboard
          </Link>{" "}
          and Atlas will get you started.
        </p>
      </Card>
    );
  }

  const minutes = Math.max(1, Math.round(data.durationMs / 60_000));
  const sessionHref = `/student/courses/${data.courseId}/mastery-path/session/${data.sessionId}`;

  const headline = coachRecap ?? buildHeadline(data.accuracyPct, data.topicName);

  return (
    <Card>
      <EyebrowRow eyebrow="Yesterday" streak={data.streak} />
      <h2 className="mb-2 text-[var(--type-h2)] font-semibold leading-tight tracking-tight text-ink">
        {headline}
      </h2>
      <p className="text-sm leading-relaxed text-ink-muted">
        {minutes} minute{minutes === 1 ? "" : "s"} on {data.topicName} —{" "}
        {data.correctCount} of {data.totalQuestions} correct (
        {data.accuracyPct}%).
      </p>
      <div className="mt-4">
        <Link
          href={sessionHref}
          className="text-xs font-semibold text-momentum hover:text-momentum-deep"
        >
          See the session ›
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
      data-testid="yesterday-card"
    >
      {children}
    </section>
  );
}

function EyebrowRow({
  eyebrow,
  streak,
}: {
  eyebrow: string;
  streak: StreakBlock | null;
}) {
  const showStreak = !!streak && streak.current > 0;
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        {eyebrow}
      </p>
      {showStreak ? (
        <span
          className={cn(
            "inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums",
            streak!.state === "active"
              ? "text-momentum"
              : "text-ink-subtle",
          )}
          data-testid="streak-chip"
          title={
            streak!.state === "broken_today"
              ? "Finish a session today to keep the streak."
              : `${streak!.current} day${streak!.current === 1 ? "" : "s"} of studying in a row.`
          }
        >
          <Flame className="h-3 w-3" aria-hidden />
          {streak!.current} day streak
        </span>
      ) : null}
    </div>
  );
}

function buildHeadline(accuracyPct: number, topicName: string): string {
  if (accuracyPct >= 90) return `You crushed ${topicName}.`;
  if (accuracyPct >= 75) return `Solid work on ${topicName}.`;
  if (accuracyPct >= 50) return `You moved on ${topicName}.`;
  if (accuracyPct >= 25) return `Tough day on ${topicName} — but you stayed in it.`;
  return `Showing up was the win on ${topicName}.`;
}
