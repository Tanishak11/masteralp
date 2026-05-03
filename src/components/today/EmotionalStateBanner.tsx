"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { HeartPulse } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * EmotionalStateBanner — Phase 24 (Pillar 8) P-ei/1.
 *
 * Calm intervention banner shown on /today when the auto-detector
 * has flagged a discouragement pattern (4+ wrong in a row + confidence
 * dropping). Plan §4.8: growth-mindset reframe — "this concept is new.
 * The 'I get it' moment usually arrives 2-3 sessions in."
 *
 * Two actions:
 *   • Pick up the session — resume with the calmer framing.
 *   • Take a 10-minute breather — RESCUE-style step-away via the
 *     existing pause infrastructure (`pauseUntil` on User.preferences).
 *     Once paused, the today-action card and intervention banners
 *     suppress themselves until the pause expires.
 *
 * Renders nothing when state === null.
 */

type Status =
  | { state: null }
  | {
      state: "discouragement";
      sessionId: string;
      courseId: string;
      topicName: string;
      wrongStreak: number;
      confidenceDelta: number;
    }
  | {
      state: "anxiety";
      sessionId: string | null;
      courseId: string | null;
      topicName: string | null;
      blurCount: number;
    };

type StatusResponse = { status: Status };

const BREATHER_MINUTES = 10;

export function EmotionalStateBanner() {
  const [status, setStatus] = useState<Status | null>(null);
  const [breatherPending, setBreatherPending] = useState(false);
  const [breatherDone, setBreatherDone] = useState(false);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch("/api/student/emotional-state");
        if (unmounted || !res.ok) return;
        const json = (await res.json()) as StatusResponse;
        if (unmounted) return;
        setStatus(json.status);
      } catch {
        // Silent — calm intervention is a nice-to-have.
      }
    })();
    return () => {
      unmounted = true;
    };
  }, []);

  async function takeBreather() {
    if (breatherPending || breatherDone) return;
    setBreatherPending(true);
    try {
      const until = new Date(
        Date.now() + BREATHER_MINUTES * 60 * 1000,
      ).toISOString();
      const res = await fetch("/api/user/preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pauseUntil: until }),
      });
      if (res.ok) setBreatherDone(true);
    } catch {
      // Silent — falls through, button just stays clickable.
    } finally {
      setBreatherPending(false);
    }
  }

  if (!status || status.state === null) return null;

  if (breatherDone) {
    return (
      <section
        className={cn(
          "mb-6 flex items-start gap-3 rounded-card border border-sky-500/40 bg-sky-500/5",
          "px-4 py-3 sm:px-5 sm:py-4",
        )}
        data-testid="emotional-state-banner"
        data-state="breather-set"
      >
        <HeartPulse
          className="mt-0.5 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-300"
          aria-hidden
        />
        <p className="text-sm leading-relaxed text-ink">
          Atlas is paused for {BREATHER_MINUTES} minutes. Step away —
          we&apos;ll be quiet until you&apos;re ready.
        </p>
      </section>
    );
  }

  const sessionHref =
    status.sessionId && status.courseId
      ? `/student/courses/${status.courseId}/mastery-path/session/${status.sessionId}`
      : null;

  const headline =
    status.state === "anxiety"
      ? "Quick check-in."
      : `${status.topicName ?? "This concept"} is being tricky.`;

  const body =
    status.state === "anxiety" ? (
      <>
        Lots of tab-switching just now —{" "}
        <span className="text-ink">that's a sign to slow down</span>. The
        work waits. Take a breath; come back when your attention is on
        one thing.
      </>
    ) : (
      <>
        {status.wrongStreak} in a row, confidence dropping —{" "}
        <span className="text-ink">that's normal</span>. This concept is
        new; the &quot;I get it&quot; moment usually arrives 2–3 sessions
        in. Stretch, breathe, and resume only if you want.
      </>
    );

  return (
    <section
      className={cn(
        "mb-6 flex items-start gap-3 rounded-card border border-sky-500/40 bg-sky-500/5",
        "px-4 py-3 sm:px-5 sm:py-4",
      )}
      data-testid="emotional-state-banner"
      data-state={status.state}
    >
      <HeartPulse
        className="mt-0.5 h-4 w-4 shrink-0 text-sky-700 dark:text-sky-300"
        aria-hidden
      />
      <div className="flex-1">
        <p className="text-sm font-semibold text-ink">{headline}</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">{body}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {sessionHref ? (
            <Link
              href={sessionHref}
              className="text-xs font-semibold text-momentum hover:text-momentum-deep"
            >
              Pick up the session ›
            </Link>
          ) : null}
          <button
            type="button"
            onClick={takeBreather}
            disabled={breatherPending}
            className={cn(
              "text-xs font-semibold text-ink-muted hover:text-ink",
              "disabled:cursor-not-allowed disabled:opacity-60",
            )}
            data-testid="emotional-state-breather"
          >
            {breatherPending
              ? "Pausing…"
              : `Take a ${BREATHER_MINUTES}-min breather`}
          </button>
        </div>
      </div>
    </section>
  );
}
