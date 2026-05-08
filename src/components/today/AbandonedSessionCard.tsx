"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, RotateCw } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * AbandonedSessionCard — Phase 24 (Pillar 10) P-resume/1.
 *
 * Calm "Pick up where you left off" card. Plan §4.10:
 *   "Mid-session abandon — Next visit, Atlas opens to *the exact
 *    spot*. Nothing lost."
 *
 * Renders nothing in the active case (no abandoned session).
 */

type Status =
  | { hasAbandoned: false }
  | {
      hasAbandoned: true;
      sessionId: string;
      courseId: string;
      courseTitle: string;
      topicName: string;
      lastTouchedAt: string;
      hoursSinceTouched: number;
    };

export function AbandonedSessionCard({
  courseId,
}: { courseId?: string } = {}) {
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const url = courseId
          ? `/api/student/abandoned-session?courseId=${encodeURIComponent(courseId)}`
          : "/api/student/abandoned-session";
        const res = await fetch(url);
        if (unmounted || !res.ok) return;
        const json = (await res.json()) as Status;
        if (unmounted) return;
        setStatus(json);
      } catch {
        // Silent — calm card.
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [courseId]);

  if (!status || !status.hasAbandoned) return null;

  const sessionHref = `/student/courses/${status.courseId}/mastery-path/session/${status.sessionId}`;

  return (
    <section
      className={cn(
        "mb-6 flex items-start gap-3 rounded-card border border-momentum/30 bg-momentum/5",
        "px-4 py-3 sm:px-5 sm:py-4",
      )}
      data-testid="abandoned-session-card"
    >
      <RotateCw className="mt-0.5 h-4 w-4 shrink-0 text-momentum" aria-hidden />
      <div className="flex-1">
        <p className="text-sm font-semibold text-ink">
          Pick up where you left off.
        </p>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">
          You stepped away from {status.topicName}
          {status.courseTitle ? ` (${status.courseTitle})` : ""}{" "}
          {humanizeHours(status.hoursSinceTouched)} ago. The session is
          right where you left it.
        </p>
        <Link
          href={sessionHref}
          className={cn(
            "mt-3 inline-flex items-center gap-1.5 rounded-pill",
            "bg-momentum px-3 py-1.5 text-[11px] font-bold text-white",
            "shadow-[var(--depth-1)] transition-colors hover:bg-momentum-deep",
          )}
        >
          Resume
          <ArrowRight className="h-3 w-3" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

function humanizeHours(hours: number): string {
  if (hours < 1) return "less than an hour";
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}
