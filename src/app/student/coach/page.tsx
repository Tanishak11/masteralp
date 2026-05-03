"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Brain, Clock, Eye, Loader2, PauseCircle, PlayCircle, Sun, Users } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * /student/coach — Phase 22 (Pillar 4) P22/1.
 *
 * The Learner Profile surface. The plan calls this a quietly powerful
 * metacognitive mirror: students who learn how they learn outperform
 * peers who don't. This first slice ships **Rhythms** only — the
 * "best day · best time · mean session length" read of the student's
 * own working pattern, computed from completed sessions.
 *
 * Follow-on slices (P22 2/N+):
 *   - Patterns card: Coach-written narrative ("you're more confident
 *     than accurate on short-answer …").
 *   - Calibration chart: confidence vs accuracy over time.
 *   - Memory editor: AgentMemory rows, searchable + provenance link.
 */

type Rhythms =
  | { enoughData: false; sampleSize: number }
  | {
      enoughData: true;
      sampleSize: number;
      bestDayOfWeek: { index: number; name: string; sessionCount: number };
      bestTimeBand: { label: string; sessionCount: number };
      meanSessionMinutes: number;
      hardestDayOfWeek: { index: number; name: string; sessionCount: number } | null;
    };

type RhythmsResponse = { rhythms: Rhythms };

type CalibrationBucket = {
  confidence: number;
  n: number;
  expectedPct: number;
  actualPct: number;
  gapPct: number;
};

type Calibration =
  | { enoughData: false; sampleSize: number }
  | {
      enoughData: true;
      sampleSize: number;
      buckets: CalibrationBucket[];
      meanAbsoluteGap: number;
      signedMeanGap: number;
      verdict:
        | "well-calibrated"
        | "slightly overconfident"
        | "overconfident"
        | "slightly underconfident"
        | "underconfident";
    };

type CalibrationResponse = { calibration: Calibration };

type MemoryEntry = {
  id: string;
  type: "MISCONCEPTION" | "PREFERENCE" | "GOAL" | "FACT" | "BEHAVIOR";
  content: string;
  source: string;
  courseId: string | null;
  updatedAt: string;
};

type MemoryPreview = {
  entries: MemoryEntry[];
  totalCount: number;
};

type MemoryPreviewResponse = { preview: MemoryPreview };

type Patterns =
  | { enoughData: false; reason: "thin" | "agent_failed" }
  | { enoughData: true; bullets: string[] };

type PatternsResponse = { patterns: Patterns };

type TonePreference = "DIRECT" | "WARM" | "COACH" | "QUIET";
type ToneOption = {
  value: TonePreference;
  label: string;
  description: string;
};
const TONE_OPTIONS: ToneOption[] = [
  { value: "DIRECT", label: "Direct", description: "Concise. No padding. Get to the point." },
  { value: "WARM", label: "Warm", description: "Encouraging. Occasional reassurance." },
  { value: "COACH", label: "Coach", description: "Explicit motivation. Push-mode." },
  { value: "QUIET", label: "Quiet", description: "Minimum text. No nudges." },
];

export default function CoachPage() {
  const [rhythms, setRhythms] = useState<Rhythms | null>(null);
  const [rhythmsError, setRhythmsError] = useState(false);
  const [calibration, setCalibration] = useState<Calibration | null>(null);
  const [calibrationError, setCalibrationError] = useState(false);
  const [memory, setMemory] = useState<MemoryPreview | null>(null);
  const [memoryError, setMemoryError] = useState(false);
  const [patterns, setPatterns] = useState<Patterns | null>(null);
  const [patternsError, setPatternsError] = useState(false);
  const [tone, setTone] = useState<TonePreference | null>(null);
  const [tonePending, setTonePending] = useState<TonePreference | null>(null);
  const [toneError, setToneError] = useState(false);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch("/api/student/learner-profile/rhythms");
        if (unmounted) return;
        if (!res.ok) {
          setRhythmsError(true);
          return;
        }
        const json = (await res.json()) as RhythmsResponse;
        if (unmounted) return;
        setRhythms(json.rhythms);
      } catch {
        if (!unmounted) setRhythmsError(true);
      }
    })();
    return () => {
      unmounted = true;
    };
  }, []);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch("/api/student/learner-profile/calibration");
        if (unmounted) return;
        if (!res.ok) {
          setCalibrationError(true);
          return;
        }
        const json = (await res.json()) as CalibrationResponse;
        if (unmounted) return;
        setCalibration(json.calibration);
      } catch {
        if (!unmounted) setCalibrationError(true);
      }
    })();
    return () => {
      unmounted = true;
    };
  }, []);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch("/api/student/learner-profile/memory-preview");
        if (unmounted) return;
        if (!res.ok) {
          setMemoryError(true);
          return;
        }
        const json = (await res.json()) as MemoryPreviewResponse;
        if (unmounted) return;
        setMemory(json.preview);
      } catch {
        if (!unmounted) setMemoryError(true);
      }
    })();
    return () => {
      unmounted = true;
    };
  }, []);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch("/api/student/learner-profile/patterns");
        if (unmounted) return;
        if (!res.ok) {
          setPatternsError(true);
          return;
        }
        const json = (await res.json()) as PatternsResponse;
        if (unmounted) return;
        setPatterns(json.patterns);
      } catch {
        if (!unmounted) setPatternsError(true);
      }
    })();
    return () => {
      unmounted = true;
    };
  }, []);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch("/api/student/emotional-tone");
        if (unmounted) return;
        if (!res.ok) {
          setToneError(true);
          return;
        }
        const json = (await res.json()) as { preference: TonePreference };
        if (unmounted) return;
        setTone(json.preference);
      } catch {
        if (!unmounted) setToneError(true);
      }
    })();
    return () => {
      unmounted = true;
    };
  }, []);

  async function chooseTone(next: TonePreference) {
    if (tonePending) return;
    if (next === tone) return;
    const previous = tone;
    // Optimistic update — flip immediately so the tap feels instant.
    // Roll back on failure.
    setTone(next);
    setTonePending(next);
    setToneError(false);
    try {
      const res = await fetch("/api/student/emotional-tone", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preference: next }),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
    } catch {
      setTone(previous);
      setToneError(true);
    } finally {
      setTonePending(null);
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-8">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-momentum">
          Learner profile
        </p>
        <h1 className="text-[var(--type-h1)] font-semibold leading-tight tracking-tight text-ink">
          How you learn
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          A read of your own working pattern, drawn from your completed
          sessions.
        </p>
      </header>

      <PatternsCard patterns={patterns} error={patternsError} />

      <div className="mt-6">
        <RhythmsCard rhythms={rhythms} error={rhythmsError} />
      </div>

      <div className="mt-6">
        <CalibrationCard calibration={calibration} error={calibrationError} />
      </div>

      <div className="mt-6">
        <MemoryPreviewCard memory={memory} error={memoryError} />
      </div>

      <div className="mt-6">
        <CohortComparisonReadout />
      </div>

      <div className="mt-10 border-t border-border pt-8">
        <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          Settings
        </p>
        <ToneCard
          tone={tone}
          tonePending={tonePending}
          error={toneError}
          onChoose={(t) => void chooseTone(t)}
        />
        <div className="mt-4">
          <PauseCard />
        </div>
        <div className="mt-4">
          <CohortComparisonCard />
        </div>
      </div>
    </main>
  );
}

// ─── Subcomponents ──────────────────────────────────────────────

function RhythmsCard({
  rhythms,
  error,
}: {
  rhythms: Rhythms | null;
  error: boolean;
}) {
  if (error) {
    return (
      <Card>
        <Eyebrow>Your rhythms</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          Couldn't load your rhythms. Try again in a moment.
        </p>
      </Card>
    );
  }
  if (!rhythms) {
    return (
      <Card>
        <Eyebrow>Your rhythms</Eyebrow>
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Reading your pattern…
        </div>
      </Card>
    );
  }

  if (!rhythms.enoughData) {
    return (
      <Card>
        <Eyebrow>Your rhythms</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          We need a few more completed sessions before we can read your
          pattern honestly.
        </p>
        <p className="mt-2 text-[11px] text-ink-subtle">
          {rhythms.sampleSize === 0
            ? "No completed sessions yet."
            : `${rhythms.sampleSize} completed so far — a few more and this card fills in.`}
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <Eyebrow>Your rhythms</Eyebrow>
      <p className="text-sm leading-relaxed text-ink-muted">You learn best…</p>

      <ul className="mt-4 space-y-3">
        <RhythmRow
          icon={<Sun className="h-4 w-4 text-momentum" aria-hidden />}
          headline={`${rhythms.bestDayOfWeek.name}s, ${rhythms.bestTimeBand.label}`}
          sub={`${rhythms.bestDayOfWeek.sessionCount} completed sessions on ${rhythms.bestDayOfWeek.name}, mostly in the ${rhythms.bestTimeBand.label}`}
        />
        <RhythmRow
          icon={<Clock className="h-4 w-4 text-momentum" aria-hidden />}
          headline={`${rhythms.meanSessionMinutes}-minute focused blocks`}
          sub={`Mean across ${rhythms.sampleSize} completed session${rhythms.sampleSize === 1 ? "" : "s"}`}
        />
      </ul>

      {rhythms.hardestDayOfWeek ? (
        <div className="mt-5 rounded-card border border-border bg-canvas px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-subtle">
            Your hardest day
          </p>
          <p className="mt-1 text-sm text-ink">
            {rhythms.hardestDayOfWeek.name}s — only{" "}
            {rhythms.hardestDayOfWeek.sessionCount} completed session
            {rhythms.hardestDayOfWeek.sessionCount === 1 ? "" : "s"} so far.
          </p>
        </div>
      ) : null}
    </Card>
  );
}

function RhythmRow({
  icon,
  headline,
  sub,
}: {
  icon: React.ReactNode;
  headline: string;
  sub: string;
}) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="flex-1">
        <p className="text-sm font-medium text-ink">{headline}</p>
        <p className="mt-0.5 text-[11px] text-ink-subtle">{sub}</p>
      </div>
    </li>
  );
}

// ─── Calibration card ───────────────────────────────────────────

function CalibrationCard({
  calibration,
  error,
}: {
  calibration: Calibration | null;
  error: boolean;
}) {
  if (error) {
    return (
      <Card>
        <Eyebrow>Calibration</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          Couldn't load your calibration data. Try again in a moment.
        </p>
      </Card>
    );
  }
  if (!calibration) {
    return (
      <Card>
        <Eyebrow>Calibration</Eyebrow>
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Comparing your confidence to your accuracy…
        </div>
      </Card>
    );
  }
  if (!calibration.enoughData) {
    return (
      <Card>
        <Eyebrow>Calibration</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          Not enough confidence-rated answers yet to read the gap
          honestly.
        </p>
        <p className="mt-2 text-[11px] text-ink-subtle">
          {calibration.sampleSize} answered so far — a few more and this
          card fills in.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <Eyebrow>Calibration</Eyebrow>
      <p className="text-sm leading-relaxed text-ink">
        You're {emphasizeVerdict(calibration.verdict)}.
      </p>
      <p className="mt-1 text-[11px] text-ink-subtle">
        Mean gap {Math.abs(calibration.signedMeanGap)}pp{" "}
        {calibration.signedMeanGap > 0
          ? "(stated > actual)"
          : calibration.signedMeanGap < 0
            ? "(stated < actual)"
            : ""}{" "}
        across {calibration.sampleSize} confidence-rated answer
        {calibration.sampleSize === 1 ? "" : "s"}.
      </p>

      <div className="mt-5 space-y-2.5">
        {calibration.buckets.map((b) => (
          <CalibrationRow key={b.confidence} bucket={b} />
        ))}
      </div>
    </Card>
  );
}

function CalibrationRow({ bucket }: { bucket: CalibrationBucket }) {
  const overshoot = bucket.gapPct > 0;
  return (
    <div className="grid grid-cols-[44px_1fr_auto] items-center gap-3">
      <div className="text-[11px] font-semibold text-ink-subtle">
        Conf {bucket.confidence}
      </div>
      <div className="relative h-5 rounded-full bg-canvas">
        {/* Expected target marker — the "ideal" calibration line. */}
        <span
          className="absolute top-0 h-full w-px bg-ink-subtle/60"
          style={{ left: `${bucket.expectedPct}%` }}
          aria-hidden
        />
        {/* Actual accuracy bar. */}
        <span
          className={cn(
            "absolute top-0 h-full rounded-full",
            Math.abs(bucket.gapPct) <= 10
              ? "bg-emerald-500/70"
              : overshoot
                ? "bg-amber-500/70"
                : "bg-sky-500/70",
          )}
          style={{ width: `${bucket.actualPct}%` }}
          aria-hidden
        />
      </div>
      <div className="text-right text-[11px] tabular-nums text-ink-muted">
        {bucket.actualPct}% · n={bucket.n}
      </div>
    </div>
  );
}

function emphasizeVerdict(v: Calibration extends { verdict: infer T } ? T : string) {
  // Lowercase verdict reads naturally inside the sentence; we keep it
  // as-is. Returning a string keeps the page-level type loose.
  return v as string;
}

// ─── Memory preview card ────────────────────────────────────────

function MemoryPreviewCard({
  memory,
  error,
}: {
  memory: MemoryPreview | null;
  error: boolean;
}) {
  if (error) {
    return (
      <Card>
        <Eyebrow>What Atlas knows about you</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          Couldn't load your memory. Try again in a moment.
        </p>
      </Card>
    );
  }
  if (!memory) {
    return (
      <Card>
        <Eyebrow>What Atlas knows about you</Eyebrow>
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Pulling your memory…
        </div>
      </Card>
    );
  }
  if (memory.entries.length === 0) {
    return (
      <Card>
        <Eyebrow>What Atlas knows about you</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          No memories yet. As you work through sessions, your
          preferences, goals, and misconceptions will appear here.
        </p>
      </Card>
    );
  }

  const previewCount = memory.entries.length;
  const more = memory.totalCount - previewCount;

  return (
    <Card>
      <Eyebrow>What Atlas knows about you</Eyebrow>
      <p className="text-sm leading-relaxed text-ink-muted">
        {memory.totalCount} fact{memory.totalCount === 1 ? "" : "s"} —
        {previewCount === memory.totalCount
          ? " all shown below."
          : ` showing the ${previewCount} most recent.`}
      </p>

      <ul className="mt-4 space-y-3">
        {memory.entries.map((e) => (
          <li
            key={e.id}
            className="flex items-start gap-3"
            data-testid="memory-preview-entry"
          >
            <TypePill type={e.type} />
            <div className="min-w-0 flex-1">
              <p className="text-sm leading-snug text-ink">{e.content}</p>
              <p className="mt-0.5 text-[11px] text-ink-subtle">
                from {e.source} · updated {formatDateShort(e.updatedAt)}
              </p>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-5 flex items-center justify-between gap-3">
        <p className="inline-flex items-center gap-1.5 text-[11px] text-ink-subtle">
          <Brain className="h-3 w-3" aria-hidden />
          You own this. Edit, export, or forget anything.
        </p>
        <Link
          href="/student/memory"
          className="text-xs font-semibold text-momentum hover:text-momentum-deep"
        >
          {more > 0
            ? `Edit all ${memory.totalCount} ›`
            : "Edit memory ›"}
        </Link>
      </div>
    </Card>
  );
}

function TypePill({ type }: { type: MemoryEntry["type"] }) {
  const tone =
    type === "MISCONCEPTION"
      ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
      : type === "PREFERENCE"
        ? "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300"
        : type === "GOAL"
          ? "border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300"
          : type === "BEHAVIOR"
            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            : "border-border bg-card text-ink-muted";
  return (
    <span
      className={cn(
        "mt-0.5 inline-flex shrink-0 items-center rounded-pill border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em]",
        tone,
      )}
    >
      {type.toLowerCase()}
    </span>
  );
}

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// ─── Pause Atlas card (Pillar 10) ──────────────────────────────

const PAUSE_PRESETS: Array<{ label: string; days: number }> = [
  { label: "1 day", days: 1 },
  { label: "3 days", days: 3 },
  { label: "1 week", days: 7 },
];

function PauseCard() {
  const [pauseUntil, setPauseUntil] = useState<string | null | undefined>(
    undefined,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch("/api/user/preferences");
        if (unmounted) return;
        if (!res.ok) {
          setError(true);
          return;
        }
        const json = (await res.json()) as { pauseUntil?: string | null };
        if (unmounted) return;
        setPauseUntil(json.pauseUntil ?? null);
      } catch {
        if (!unmounted) setError(true);
      }
    })();
    return () => {
      unmounted = true;
    };
  }, []);

  async function patch(next: string | null) {
    if (pending) return;
    const previous = pauseUntil ?? null;
    setPauseUntil(next);
    setPending(true);
    setError(false);
    try {
      const res = await fetch("/api/user/preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pauseUntil: next }),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
    } catch {
      setPauseUntil(previous);
      setError(true);
    } finally {
      setPending(false);
    }
  }

  function pauseFor(days: number) {
    const ts = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    void patch(ts);
  }

  function resume() {
    void patch(null);
  }

  // Loading state — kept calm, no spinner; the card is a low-priority
  // setting and the placeholder text is a reasonable read.
  if (pauseUntil === undefined) {
    return (
      <Card>
        <Eyebrow>Take a break</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          Loading your pause status…
        </p>
      </Card>
    );
  }

  const pausedThroughMs = pauseUntil ? new Date(pauseUntil).getTime() : 0;
  const isPaused = pausedThroughMs > Date.now();

  return (
    <Card>
      <Eyebrow>Take a break</Eyebrow>
      {isPaused ? (
        <>
          <p className="text-sm leading-relaxed text-ink">
            Atlas is paused until{" "}
            <strong className="font-semibold">
              {formatPauseDate(pauseUntil!)}
            </strong>
            . No nudges, no streak penalty.
          </p>
          <button
            type="button"
            onClick={() => resume()}
            disabled={pending}
            className={cn(
              "mt-4 inline-flex items-center gap-1.5 rounded-pill bg-momentum px-4 py-2 text-xs font-bold text-white",
              "shadow-[var(--depth-1)] transition-colors hover:bg-momentum-deep",
              "disabled:cursor-not-allowed disabled:opacity-60",
            )}
            data-testid="pause-resume-now"
          >
            <PlayCircle className="h-3.5 w-3.5" aria-hidden />
            Resume now
          </button>
        </>
      ) : (
        <>
          <p className="text-sm leading-relaxed text-ink-muted">
            Pause Atlas — no nudges, no streak penalty. Atlas comes back
            gently when the pause ends.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {PAUSE_PRESETS.map((p) => (
              <button
                key={p.days}
                type="button"
                onClick={() => pauseFor(p.days)}
                disabled={pending}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-pill border border-border bg-card px-3 py-1.5 text-xs font-semibold text-ink",
                  "transition-colors hover:bg-canvas",
                  "disabled:cursor-not-allowed disabled:opacity-60",
                )}
                data-testid={`pause-preset-${p.days}d`}
              >
                <PauseCircle className="h-3.5 w-3.5" aria-hidden />
                Pause for {p.label}
              </button>
            ))}
          </div>
        </>
      )}
      {error ? (
        <p
          className="mt-3 rounded-card border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300"
          role="alert"
          data-testid="pause-error"
        >
          Couldn't update your pause. Try again in a moment.
        </p>
      ) : null}
      <p className="mt-3 text-[11px] text-ink-subtle">
        Honored progressively across surfaces — re-engagement banner +
        nudge suppression land in follow-on slices.
      </p>
    </Card>
  );
}

function formatPauseDate(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

// ─── Cohort comparison readout (Pillar 4) ──────────────────────

type CohortComparisonData = {
  studentPercentile: number;
  metric: string;
  description: string;
};

function CohortComparisonReadout() {
  const [comparison, setComparison] = useState<CohortComparisonData | null>(
    null,
  );

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch(
          "/api/student/learner-profile/cohort-comparison",
        );
        if (unmounted || !res.ok) return;
        const json = (await res.json()) as {
          comparison: CohortComparisonData | null;
        };
        if (unmounted) return;
        setComparison(json.comparison);
      } catch {
        // Silent — readout is opt-in + has-enough-data gated; null is the
        // default visual.
      }
    })();
    return () => {
      unmounted = true;
    };
  }, []);

  if (!comparison) return null;

  return (
    <Card>
      <Eyebrow>Cohort comparison</Eyebrow>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm leading-relaxed text-ink">
          {comparison.description}
        </p>
        <span
          className="shrink-0 rounded-pill border border-border bg-canvas px-2 py-0.5 text-xs font-semibold tabular-nums text-ink-muted"
          data-testid="cohort-comparison-percentile"
        >
          p{comparison.studentPercentile}
        </span>
      </div>
      <p className="mt-2 text-[11px] text-ink-subtle">
        Private to you. Atlas never shows leaderboards or names.
      </p>
    </Card>
  );
}

// ─── Cohort comparison opt-in card (Pillar 4) ──────────────────

function CohortComparisonCard() {
  const [optIn, setOptIn] = useState<boolean | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch("/api/user/preferences");
        if (unmounted) return;
        if (!res.ok) {
          setError(true);
          return;
        }
        const json = (await res.json()) as { cohortComparisonOptIn?: boolean };
        if (unmounted) return;
        setOptIn(Boolean(json.cohortComparisonOptIn));
      } catch {
        if (!unmounted) setError(true);
      }
    })();
    return () => {
      unmounted = true;
    };
  }, []);

  async function toggle(next: boolean) {
    if (pending) return;
    const previous = optIn ?? false;
    setOptIn(next);
    setPending(true);
    setError(false);
    try {
      const res = await fetch("/api/user/preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cohortComparisonOptIn: next }),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
    } catch {
      setOptIn(previous);
      setError(true);
    } finally {
      setPending(false);
    }
  }

  if (optIn === undefined) {
    return (
      <Card>
        <Eyebrow>Cohort comparison</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          Loading your preference…
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <Eyebrow>Cohort comparison</Eyebrow>
      <p className="text-sm leading-relaxed text-ink-muted">
        See how your focused-block length compares to the rest of your
        course. Off by default — comparisons can sting, so it&apos;s your
        call. Atlas only ever surfaces a private percentile, never a
        leaderboard.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => toggle(!optIn)}
          disabled={pending}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-pill px-4 py-2 text-xs font-bold",
            "shadow-[var(--depth-1)] transition-colors",
            "disabled:cursor-not-allowed disabled:opacity-60",
            optIn
              ? "bg-momentum text-white hover:bg-momentum-deep"
              : "border border-border bg-card text-ink hover:bg-canvas",
          )}
          data-testid="cohort-comparison-toggle"
          aria-pressed={optIn}
        >
          <Users className="h-3.5 w-3.5" aria-hidden />
          {optIn ? "On — turn off" : "Turn on"}
        </button>
      </div>
      {error ? (
        <p
          className="mt-3 rounded-card border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300"
          role="alert"
          data-testid="cohort-comparison-error"
        >
          Couldn&apos;t update your preference. Try again in a moment.
        </p>
      ) : null}
    </Card>
  );
}

// ─── Patterns card ──────────────────────────────────────────────

function PatternsCard({
  patterns,
  error,
}: {
  patterns: Patterns | null;
  error: boolean;
}) {
  if (error) {
    return (
      <Card>
        <PatternsEyebrow />
        <p className="text-sm leading-relaxed text-ink-muted">
          Couldn't load Atlas's read of your patterns. Try again in a
          moment.
        </p>
      </Card>
    );
  }
  if (!patterns) {
    return (
      <Card>
        <PatternsEyebrow />
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Reading the story your data tells…
        </div>
      </Card>
    );
  }
  if (!patterns.enoughData) {
    const sub =
      patterns.reason === "agent_failed"
        ? "Atlas couldn't write an honest read this time. Refresh in a moment."
        : "A few more completed sessions and a handful of confidence-rated answers and Atlas can name the story your data tells.";
    return (
      <Card>
        <PatternsEyebrow />
        <p className="text-sm leading-relaxed text-ink-muted">{sub}</p>
      </Card>
    );
  }

  return (
    <Card>
      <PatternsEyebrow />
      <ul className="space-y-3">
        {patterns.bullets.map((b, i) => (
          <li key={i} className="flex items-start gap-3" data-testid="patterns-bullet">
            <span
              className="mt-1.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-momentum"
              aria-hidden
            />
            <p className="text-sm leading-relaxed text-ink">{b}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PatternsEyebrow() {
  return (
    <div className="mb-3 inline-flex items-center gap-1.5 rounded-pill border border-momentum/30 bg-momentum/5 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-momentum">
      <Eye className="h-3 w-3" aria-hidden />
      Atlas has noticed
    </div>
  );
}

// ─── Tone card ──────────────────────────────────────────────────

function ToneCard({
  tone,
  tonePending,
  error,
  onChoose,
}: {
  tone: TonePreference | null;
  tonePending: TonePreference | null;
  error: boolean;
  onChoose: (t: TonePreference) => void;
}) {
  return (
    <Card>
      <Eyebrow>How Atlas talks to you</Eyebrow>
      <p className="mb-4 text-sm leading-relaxed text-ink-muted">
        Coach honors this everywhere — the daily front door, the
        Analysis Card header, post-session recap. Pick what fits your
        week; change it any time.
      </p>

      {error ? (
        <p
          className="mb-3 rounded-card border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300"
          role="alert"
          data-testid="tone-error"
        >
          Couldn't save your choice. Try again in a moment.
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {TONE_OPTIONS.map((opt) => {
          const selected = tone === opt.value;
          const pending = tonePending === opt.value;
          const loading = tone === null && !error;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChoose(opt.value)}
              disabled={loading || tonePending !== null}
              aria-pressed={selected}
              className={cn(
                "flex flex-col items-start gap-1 rounded-card border px-4 py-3 text-left",
                "transition-colors duration-150",
                selected
                  ? "border-momentum bg-momentum/10"
                  : "border-border bg-card hover:bg-canvas",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-momentum",
                "disabled:cursor-not-allowed",
                loading ? "opacity-60" : "",
              )}
              data-testid={`tone-option-${opt.value.toLowerCase()}`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span
                  className={cn(
                    "text-sm font-semibold",
                    selected ? "text-ink" : "text-ink",
                  )}
                >
                  {opt.label}
                </span>
                {selected ? (
                  <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-momentum">
                    {pending ? "Saving…" : "Active"}
                  </span>
                ) : null}
              </div>
              <p className="text-[11px] leading-snug text-ink-subtle">
                {opt.description}
              </p>
            </button>
          );
        })}
      </div>

      <p className="mt-3 text-[11px] text-ink-subtle">
        Wired to storage today; agent-side honoring (recap copy,
        Analysis Card header) lands in a follow-on slice.
      </p>
    </Card>
  );
}

// ─── Chrome ─────────────────────────────────────────────────────

function Card({ children }: { children: React.ReactNode }) {
  return (
    <section
      className={cn(
        "rounded-card border border-border bg-card",
        "px-5 py-5 sm:px-6 sm:py-6",
      )}
      data-testid="learner-profile-rhythms-card"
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
