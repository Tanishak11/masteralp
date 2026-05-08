"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Target } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * ExamRunwayCard — Phase 20 (Pillar 6) P20/1.
 *
 * Calm summary card for any upcoming exam in the 14-day runway
 * window. Renders nothing when no runways are active.
 *
 * Plan §4.6 phase mapping: SURVEY (14-10d) → DRILL (9-5d) → MOCK
 * (4-2d) → CALM (1-0d). Each phase gets its own one-liner here; the
 * full per-phase surface (Knowledge Map filtering, mock exam paper,
 * post-mortem) lands in P20 follow-on slices.
 */

type Phase = "SURVEY" | "DRILL" | "MOCK" | "CALM";

type Runway = {
  runwayId: string;
  examKeyDateId: string;
  examTitle: string;
  examType: string;
  examDate: string;
  daysUntilExam: number;
  phase: Phase;
  estimatedReadiness: number;
  courseId: string;
  courseTitle: string;
};

type RunwayResponse = { runways: Runway[] };

export function ExamRunwayCard({ courseId }: { courseId?: string } = {}) {
  const [runways, setRunways] = useState<Runway[] | null>(null);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const url = courseId
          ? `/api/student/exam-runways?courseId=${encodeURIComponent(courseId)}`
          : "/api/student/exam-runways";
        const res = await fetch(url);
        if (unmounted || !res.ok) return;
        const json = (await res.json()) as RunwayResponse;
        if (unmounted) return;
        setRunways(json.runways ?? []);
      } catch {
        // swallow — card stays hidden
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [courseId]);

  if (runways === null) {
    return (
      <Card>
        <Eyebrow>On the runway</Eyebrow>
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Looking ahead…
        </div>
      </Card>
    );
  }

  if (runways.length === 0) return null;

  // Show the most imminent exam first.
  const next = [...runways].sort(
    (a, b) => a.daysUntilExam - b.daysUntilExam,
  )[0];
  const restCount = runways.length - 1;

  return (
    <Card>
      <Eyebrow>On the runway</Eyebrow>
      <div className="flex items-start gap-3">
        <Target
          className="mt-1 h-4 w-4 shrink-0 text-momentum"
          aria-hidden
        />
        <div className="flex-1">
          <h2 className="text-[var(--type-h2)] font-semibold leading-tight tracking-tight text-ink">
            {next.examTitle}
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            {next.courseTitle} · {formatDate(next.examDate)}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            {phaseCopy(next.phase, next.daysUntilExam)}
          </p>
          <div className="mt-3 flex items-center gap-3 text-[11px] text-ink-subtle">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <PhaseDot phase={next.phase} />
              {phaseLabel(next.phase)}
            </span>
            <span>·</span>
            <span>
              {next.daysUntilExam} day{next.daysUntilExam === 1 ? "" : "s"} out
            </span>
            {restCount > 0 ? (
              <>
                <span>·</span>
                <span>+{restCount} more</span>
              </>
            ) : null}
          </div>
          <div className="mt-4">
            <Link
              href={`/student/exam/${next.examKeyDateId}`}
              className="text-xs font-semibold text-momentum hover:text-momentum-deep"
            >
              Open the runway ›
            </Link>
          </div>
        </div>
      </div>
    </Card>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <section
      className={cn(
        "rounded-card border border-momentum/30 bg-momentum/5",
        "px-5 py-5 sm:px-6 sm:py-6",
      )}
      data-testid="exam-runway-card"
    >
      {children}
    </section>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-momentum">
      {children}
    </p>
  );
}

function PhaseDot({ phase }: { phase: Phase }) {
  const tone =
    phase === "SURVEY"
      ? "bg-sky-500"
      : phase === "DRILL"
        ? "bg-amber-500"
        : phase === "MOCK"
          ? "bg-violet-500"
          : "bg-emerald-500";
  return (
    <span
      className={cn("inline-block h-1.5 w-1.5 rounded-full", tone)}
      aria-hidden
    />
  );
}

function phaseLabel(phase: Phase): string {
  if (phase === "SURVEY") return "Survey";
  if (phase === "DRILL") return "Drill";
  if (phase === "MOCK") return "Mock";
  return "Calm";
}

function phaseCopy(phase: Phase, days: number): string {
  if (phase === "SURVEY") {
    return "Mapping the territory. Pinpoint weak spots before drilling them.";
  }
  if (phase === "DRILL") {
    return "Tightening the gaps. Sessions route only to exam-tested concepts now.";
  }
  if (phase === "MOCK") {
    return "Mock-exam window. One faithful run — same time, same shape — then a walk-through.";
  }
  return days <= 0
    ? "Exam day. You've done the work."
    : "Calm before the exam. Shorter sessions, no new ideas — just confidence.";
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
