"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, Loader2, Target } from "lucide-react";

import { logger } from "@/lib/logger";
import { cn } from "@/lib/utils";

import type { SessionStateV3 } from "@/lib/types/session";

/**
 * /student/exam/[examKeyDateId] — Phase 20 (Pillar 6) P20/2.
 *
 * Per-exam runway detail surface. Calm read with a phase-specific
 * action block on top of the shared concept list. Phase mapping:
 *
 *   SURVEY (14-10d) — read the territory, spot weak nodes
 *   DRILL  (9-5d)   — drill the lowest-mastery concepts
 *   MOCK   (4-2d)   — generate a faithful mock paper (P20/3)
 *   CALM   (1-0d)   — short sessions only, no new ideas (P20/4)
 *
 * Concept list is the common substrate — sorted weakest-first so the
 * weak nodes are the first thing the eye lands on regardless of phase.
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

type ExamConcept = {
  conceptId: string | null;
  name: string;
  masteryScore: number;
  masteryLevel: string | null;
};

type MockPaperStatus = {
  paperId: string;
  servedAt: string | null;
  completedAt: string | null;
  scoreOverall: number | null;
};

type Detail = {
  runway: Runway;
  concepts: ExamConcept[];
  mockPaper: MockPaperStatus | null;
};

type DetailResponse =
  | { ok: true; detail: Detail }
  | { ok: false; reason: "not_found" | "not_enrolled" | "expired" };

export default function ExamRunwayPage({
  params,
}: {
  params: Promise<{ examKeyDateId: string }>;
}) {
  const { examKeyDateId } = use(params);
  const [data, setData] = useState<DetailResponse | null>(null);

  const refetch = async () => {
    try {
      const res = await fetch(`/api/student/exam-runways/${examKeyDateId}`);
      const json = (await res.json()) as DetailResponse;
      setData(json);
    } catch {
      // Keep the previous data on a transient refetch failure — better
      // than blanking the page.
    }
  };

  useEffect(() => {
    let unmounted = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/student/exam-runways/${examKeyDateId}`,
        );
        if (unmounted) return;
        const json = (await res.json()) as DetailResponse;
        if (unmounted) return;
        setData(json);
      } catch {
        if (!unmounted) {
          setData({ ok: false, reason: "not_found" });
        }
      }
    })();
    return () => {
      unmounted = true;
    };
  }, [examKeyDateId]);

  if (!data) {
    return (
      <main className="flex min-h-screen items-center justify-center px-5 py-10">
        <div className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Pulling up the runway…
        </div>
      </main>
    );
  }

  if (!data.ok) {
    return <NotFound reason={data.reason} />;
  }

  const { runway, concepts, mockPaper } = data.detail;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <BackLink />

      <header className="mb-6">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-momentum">
          Exam runway
        </p>
        <h1 className="text-[var(--type-h1)] font-semibold leading-tight tracking-tight text-ink">
          {runway.examTitle}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          {runway.courseTitle} · {formatDate(runway.examDate)}
        </p>
        <div className="mt-3 flex items-center gap-3 text-[11px] text-ink-subtle">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <PhaseDot phase={runway.phase} />
            {phaseLabel(runway.phase)} phase
          </span>
          <span>·</span>
          <span>
            {runway.daysUntilExam} day
            {runway.daysUntilExam === 1 ? "" : "s"} out
          </span>
        </div>
      </header>

      <PhaseBody
        phase={runway.phase}
        concepts={concepts}
        mockPaper={mockPaper}
        examKeyDateId={examKeyDateId}
        courseId={runway.courseId}
        onPaperGenerated={refetch}
      />

      <ConceptList
        concepts={concepts}
        phase={runway.phase}
        courseId={runway.courseId}
      />
    </main>
  );
}

// ─── Phase bodies ───────────────────────────────────────────────

function PhaseBody({
  phase,
  concepts,
  mockPaper,
  examKeyDateId,
  courseId,
  onPaperGenerated,
}: {
  phase: Phase;
  concepts: ExamConcept[];
  mockPaper: MockPaperStatus | null;
  examKeyDateId: string;
  courseId: string;
  onPaperGenerated: () => Promise<void>;
}) {
  if (phase === "SURVEY") {
    return (
      <Card>
        <Eyebrow>Survey the ground</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          Two weeks out is map-reading time. Skim the concept list below —
          the weakest nodes sit on top. Anything that looks unfamiliar is a
          good first session.
        </p>
      </Card>
    );
  }

  if (phase === "DRILL") {
    const drillTargets = concepts.filter((c) => c.masteryScore < MASTERY_DRILLED_PCT);
    return (
      <Card>
        <Eyebrow>Drill the gaps</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          Sessions now route only to exam-tested concepts. The{" "}
          <strong className="font-semibold text-ink">
            {drillTargets.length}
          </strong>{" "}
          concept{drillTargets.length === 1 ? "" : "s"} below mastery are
          the priority.
        </p>
        <DrillPick targets={drillTargets} courseId={courseId} />
      </Card>
    );
  }

  if (phase === "MOCK") {
    return (
      <Card>
        <Eyebrow>Mock-exam window</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          One faithful run — same time, same shape — then a walk-through
          of every miss. Sit it like the real thing.
        </p>
        <MockPaperBlock
          mockPaper={mockPaper}
          examKeyDateId={examKeyDateId}
          hasLinkedConcepts={concepts.some((c) => c.conceptId !== null)}
          onPaperGenerated={onPaperGenerated}
        />
      </Card>
    );
  }

  // CALM
  return (
    <Card>
      <Eyebrow>Calm before the exam</Eyebrow>
      <p className="text-sm leading-relaxed text-ink-muted">
        No new ideas now. Short sessions on the strongest concepts only —
        confidence over coverage.
      </p>
      <CalmShortSessionList concepts={concepts} courseId={courseId} />
    </Card>
  );
}

// ─── DRILL phase per-day pick (Pillar 6 §4.6) ────────────────────

/**
 * DrillPick — surfaces the single highest-priority drill target for
 * the day. Deterministic Tactician-style heuristic: lowest-mastery
 * exam-tested concept that has a real conceptId. The student still
 * gets the full list below — this just makes the natural next
 * action one tap away when they don't want to choose.
 */
function DrillPick({
  targets,
  courseId,
}: {
  targets: ExamConcept[];
  courseId: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Targets arrive sorted weakest-first; pick the first one with a
  // real conceptId (sessions can't start without it).
  const pick = targets.find((c) => c.conceptId !== null) ?? null;

  async function start() {
    if (!pick?.conceptId || pending) return;
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/api/mastery-path/session/v3/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          action: {
            conceptId: pick.conceptId,
            topicName: pick.name,
            estimatedMinutes: CONCEPT_SESSION_MINUTES,
            questionCount: CONCEPT_SESSION_QUESTIONS,
          },
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`status ${res.status}: ${text.slice(0, 200)}`);
      }
      const state = (await res.json()) as SessionStateV3;
      router.push(
        `/student/courses/${courseId}/mastery-path/session/${state.sessionId}`,
      );
    } catch (err) {
      logger.error("exam-runway: drill pick session start failed", {
        courseId,
        conceptId: pick.conceptId,
        error: err instanceof Error ? err.message : String(err),
      });
      setError("Couldn't start the session. Try again in a moment.");
      setPending(false);
    }
  }

  if (!pick) return null;

  return (
    <div
      className="mt-4 rounded-card border border-momentum/40 bg-momentum/5 px-4 py-3"
      data-testid="drill-pick"
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-momentum-deep">
        Today&apos;s drill
      </p>
      <button
        type="button"
        onClick={() => void start()}
        disabled={pending}
        className={cn(
          "mt-1 flex w-full items-center justify-between gap-3 text-left",
          "disabled:cursor-not-allowed disabled:opacity-60",
        )}
        data-testid="drill-pick-start"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-ink">
            {pick.name}
          </span>
          <span className="block text-[11px] tabular-nums text-ink-subtle">
            Lowest exam-tested mastery · {Math.round(pick.masteryScore)}% ·
            ~{CONCEPT_SESSION_MINUTES} min
          </span>
        </span>
        {pending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-muted" aria-hidden />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-momentum-deep" aria-hidden />
        )}
      </button>
      {error ? (
        <p
          className="mt-2 rounded-card border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300"
          role="alert"
          data-testid="drill-pick-error"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

// ─── CALM phase short-session list (Pillar 6 §4.6 P20/4) ─────────

const CALM_SESSION_MINUTES = 4;
const CALM_SESSION_QUESTIONS = 3;
const CALM_STRONG_THRESHOLD = 70;
const CALM_TOP_N = 3;

function CalmShortSessionList({
  concepts,
  courseId,
}: {
  concepts: ExamConcept[];
  courseId: string;
}) {
  const router = useRouter();
  const [pendingConceptId, setPendingConceptId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const strong = concepts
    .filter(
      (c) => c.conceptId !== null && c.masteryScore >= CALM_STRONG_THRESHOLD,
    )
    .sort((a, b) => b.masteryScore - a.masteryScore)
    .slice(0, CALM_TOP_N);

  async function startCalmSession(concept: ExamConcept) {
    if (!concept.conceptId || pendingConceptId) return;
    setError(null);
    setPendingConceptId(concept.conceptId);
    try {
      const res = await fetch("/api/mastery-path/session/v3/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          action: {
            conceptId: concept.conceptId,
            topicName: concept.name,
            estimatedMinutes: CALM_SESSION_MINUTES,
            questionCount: CALM_SESSION_QUESTIONS,
          },
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`status ${res.status}: ${text.slice(0, 200)}`);
      }
      const state = (await res.json()) as SessionStateV3;
      router.push(
        `/student/courses/${courseId}/mastery-path/session/${state.sessionId}`,
      );
    } catch (err) {
      logger.error("exam-runway: calm session start failed", {
        courseId,
        conceptId: concept.conceptId,
        error: err instanceof Error ? err.message : String(err),
      });
      setError("Couldn't start the session. Try again in a moment.");
      setPendingConceptId(null);
    }
  }

  if (strong.length === 0) {
    return (
      <p className="mt-3 text-xs text-ink-subtle">
        Nothing is past {CALM_STRONG_THRESHOLD}% mastery yet — pick from the
        list below; choose what feels solid and keep it short.
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-2" data-testid="calm-short-session-list">
      <p className="text-[11px] text-ink-subtle">
        {CALM_SESSION_QUESTIONS} questions · ~{CALM_SESSION_MINUTES} min ·
        confidence reps on what you already know
      </p>
      {error ? (
        <p
          className="rounded-card border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300"
          role="alert"
          data-testid="calm-session-error"
        >
          {error}
        </p>
      ) : null}
      <ul className="divide-y divide-border rounded-card border border-border bg-card">
        {strong.map((c) => (
          <li key={c.conceptId} className="px-3 py-2.5">
            <button
              type="button"
              onClick={() => void startCalmSession(c)}
              disabled={pendingConceptId !== null}
              className={cn(
                "flex w-full items-center justify-between gap-3 text-left",
                "disabled:cursor-not-allowed disabled:opacity-60",
              )}
              data-testid={`calm-session-${c.conceptId}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">
                  {c.name}
                </span>
                <span className="block text-[11px] tabular-nums text-ink-subtle">
                  {Math.round(c.masteryScore)}% mastered
                </span>
              </span>
              {pendingConceptId === c.conceptId ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-muted" aria-hidden />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-ink-subtle" aria-hidden />
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MockPaperBlock({
  mockPaper,
  examKeyDateId,
  hasLinkedConcepts,
  onPaperGenerated,
}: {
  mockPaper: MockPaperStatus | null;
  examKeyDateId: string;
  hasLinkedConcepts: boolean;
  onPaperGenerated: () => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const res = await fetch(
        `/api/student/exam-runways/${examKeyDateId}/generate-mock`,
        { method: "POST" },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          reason?: string;
        };
        throw new Error(body.reason ?? `status ${res.status}`);
      }
      await onPaperGenerated();
    } catch (err) {
      logger.error("exam-runway: mock paper generation failed", {
        examKeyDateId,
        error: err instanceof Error ? err.message : String(err),
      });
      const msg =
        err instanceof Error && err.message === "no_concepts"
          ? "This exam has no linked concepts yet — nothing to generate from."
          : "Couldn't generate the paper. Try again in a moment.";
      setError(msg);
    } finally {
      setPending(false);
    }
  }

  if (mockPaper?.completedAt) {
    return (
      <div className="mt-4 rounded-card border border-border bg-canvas px-4 py-3">
        <p className="text-xs font-semibold text-ink">Mock complete.</p>
        <p className="mt-1 text-xs text-ink-muted">
          Finished {formatDate(mockPaper.completedAt)}
          {typeof mockPaper.scoreOverall === "number"
            ? ` — ${Math.round(mockPaper.scoreOverall * 100)}% overall`
            : ""}
          .
        </p>
        <Link
          href={`/student/exam/${examKeyDateId}/mock/review`}
          className="mt-3 inline-flex items-center gap-1.5 rounded-pill bg-momentum px-4 py-2 text-xs font-bold text-white shadow-[var(--depth-1)] transition-colors hover:bg-momentum-deep"
          data-testid="exam-runway-see-review"
        >
          See review →
        </Link>
      </div>
    );
  }
  if (mockPaper?.servedAt) {
    return (
      <div className="mt-4 rounded-card border border-border bg-canvas px-4 py-3">
        <p className="text-xs font-semibold text-ink">Mock in progress.</p>
        <p className="mt-1 text-xs text-ink-muted">
          Started {formatDate(mockPaper.servedAt)}. Pick up where you left off.
        </p>
        <Link
          href={`/student/exam/${examKeyDateId}/mock`}
          className="mt-3 inline-flex items-center gap-1.5 rounded-pill bg-momentum px-4 py-2 text-xs font-bold text-white shadow-[var(--depth-1)] transition-colors hover:bg-momentum-deep"
        >
          Resume mock →
        </Link>
      </div>
    );
  }
  if (mockPaper) {
    // Generated but not yet served — link straight into exam mode.
    return (
      <div className="mt-4 rounded-card border border-border bg-canvas px-4 py-3">
        <p className="text-xs font-semibold text-ink">
          Mock paper ready.
        </p>
        <p className="mt-1 text-xs text-ink-muted">
          A faithful run — same shape as the real exam. Timer starts when
          you open it; no hints, no Atlas mid-test.
        </p>
        <Link
          href={`/student/exam/${examKeyDateId}/mock`}
          className="mt-3 inline-flex items-center gap-1.5 rounded-pill bg-momentum px-4 py-2 text-xs font-bold text-white shadow-[var(--depth-1)] transition-colors hover:bg-momentum-deep"
          data-testid="exam-runway-take-mock"
        >
          Take mock paper →
        </Link>
      </div>
    );
  }
  return (
    <div className="mt-4">
      {error ? (
        <p
          className="mb-3 rounded-card border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300"
          role="alert"
          data-testid="exam-runway-mock-error"
        >
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => void generate()}
        disabled={pending || !hasLinkedConcepts}
        aria-busy={pending}
        className={cn(
          "inline-flex items-center gap-2 rounded-pill",
          "bg-momentum px-4 py-2 text-xs font-semibold text-white",
          "shadow-[var(--depth-1)]",
          "transition-all duration-150 ease-snap hover:bg-momentum-deep",
          "disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-momentum",
        )}
        title={
          !hasLinkedConcepts
            ? "Mock paper needs at least one concept linked to the exam."
            : undefined
        }
        data-testid="exam-runway-generate-mock"
      >
        {pending ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            Generating… ~15 s
          </>
        ) : (
          <>
            <Target className="h-3.5 w-3.5" aria-hidden />
            Generate mock paper
          </>
        )}
      </button>
      {!pending && !hasLinkedConcepts ? (
        <p className="mt-2 text-[11px] text-ink-subtle">
          Disabled — no concepts linked to this exam yet.
        </p>
      ) : null}
    </div>
  );
}

// ─── Concept list ───────────────────────────────────────────────

const CONCEPT_SESSION_MINUTES = 25;
const CONCEPT_SESSION_QUESTIONS = 9;
/** ConceptMastery.score is stored 0..100 in production despite the
 *  schema comment saying 0..1. (`knowledge-map-builder.ts` has the
 *  same drift — separate cleanup.) The mastery threshold for
 *  "drilled enough to drop" is 85%. */
const MASTERY_DRILLED_PCT = 85;

function ConceptList({
  concepts,
  phase,
  courseId,
}: {
  concepts: ExamConcept[];
  phase: Phase;
  courseId: string;
}) {
  const router = useRouter();
  const [pendingConceptId, setPendingConceptId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function startConceptSession(concept: ExamConcept) {
    if (!concept.conceptId) return;
    if (pendingConceptId) return;
    setError(null);
    setPendingConceptId(concept.conceptId);
    try {
      const res = await fetch("/api/mastery-path/session/v3/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId,
          action: {
            conceptId: concept.conceptId,
            topicName: concept.name,
            estimatedMinutes: CONCEPT_SESSION_MINUTES,
            questionCount: CONCEPT_SESSION_QUESTIONS,
          },
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`status ${res.status}: ${text.slice(0, 200)}`);
      }
      const state = (await res.json()) as SessionStateV3;
      router.push(
        `/student/courses/${courseId}/mastery-path/session/${state.sessionId}`,
      );
      // Spinner stays visible during navigation — correct UX.
    } catch (err) {
      logger.error("exam-runway: concept session start failed", {
        courseId,
        conceptId: concept.conceptId,
        error: err instanceof Error ? err.message : String(err),
      });
      setError("Couldn't start the session. Try again in a moment.");
      setPendingConceptId(null);
    }
  }

  if (concepts.length === 0) {
    return (
      <section className="mt-8 rounded-card border border-border bg-card px-5 py-5">
        <Eyebrow>What's on the exam</Eyebrow>
        <p className="text-sm leading-relaxed text-ink-muted">
          The syllabus doesn't list specific concepts for this exam yet.
          When your professor maps coverage, you'll see them here.
        </p>
      </section>
    );
  }

  // DRILL phase: hide the already-mastered concepts to keep the list
  // focused on what actually needs work.
  const visible =
    phase === "DRILL"
      ? concepts.filter((c) => c.masteryScore < MASTERY_DRILLED_PCT)
      : concepts;
  const hiddenCount = concepts.length - visible.length;
  const hasLinkedConcepts = visible.some((c) => c.conceptId !== null);

  return (
    <section className="mt-8">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
          {phase === "DRILL" ? "Drill targets" : "What's on the exam"}
        </p>
        {hasLinkedConcepts ? (
          <p className="text-[11px] text-ink-subtle">
            Tap to start a focused session
          </p>
        ) : null}
      </div>
      {error ? (
        <p
          className="mb-3 rounded-card border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300"
          role="alert"
          data-testid="exam-runway-concept-error"
        >
          {error}
        </p>
      ) : null}
      <ul className="divide-y divide-border rounded-card border border-border bg-card">
        {visible.map((c, i) => (
          <ConceptRow
            key={`${c.conceptId ?? "unlinked"}-${i}`}
            concept={c}
            isPending={pendingConceptId === c.conceptId}
            isAnyPending={pendingConceptId !== null}
            onStart={() => void startConceptSession(c)}
          />
        ))}
      </ul>
      {hiddenCount > 0 ? (
        <p className="mt-3 text-[11px] text-ink-subtle">
          {hiddenCount} mastered concept{hiddenCount === 1 ? "" : "s"}{" "}
          hidden — those are already locked in.
        </p>
      ) : null}
    </section>
  );
}

function ConceptRow({
  concept,
  isPending,
  isAnyPending,
  onStart,
}: {
  concept: ExamConcept;
  isPending: boolean;
  isAnyPending: boolean;
  onStart: () => void;
}) {
  const isLinked = concept.conceptId !== null;
  const sub = isLinked
    ? masteryCopy(concept.masteryScore, concept.masteryLevel)
    : "Not yet linked to a concept node";

  if (!isLinked) {
    return (
      <li className="flex items-start gap-3 px-4 py-3">
        <MasteryDot score={concept.masteryScore} level={concept.masteryLevel} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">{concept.name}</p>
          <p className="mt-0.5 text-[11px] text-ink-subtle">{sub}</p>
        </div>
      </li>
    );
  }

  return (
    <li>
      <button
        type="button"
        onClick={onStart}
        disabled={isAnyPending}
        aria-busy={isPending}
        className={cn(
          "flex w-full items-start gap-3 px-4 py-3 text-left",
          "transition-colors duration-150",
          "hover:bg-canvas focus-visible:bg-canvas",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-momentum focus-visible:ring-offset-0",
          "disabled:cursor-not-allowed",
          !isPending && isAnyPending ? "opacity-50" : "",
        )}
      >
        <MasteryDot score={concept.masteryScore} level={concept.masteryLevel} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">{concept.name}</p>
          <p className="mt-0.5 text-[11px] text-ink-subtle">{sub}</p>
        </div>
        {isPending ? (
          <Loader2
            className="mt-1 h-4 w-4 shrink-0 animate-spin text-momentum"
            aria-hidden
          />
        ) : (
          <ChevronRight
            className="mt-1 h-4 w-4 shrink-0 text-ink-subtle"
            aria-hidden
          />
        )}
      </button>
    </li>
  );
}

function MasteryDot({
  score,
  level,
}: {
  score: number;
  level: string | null;
}) {
  const isMastered = level === "MASTERED" || score >= MASTERY_DRILLED_PCT;
  const isUnstarted =
    level === "NOT_STARTED" || (score === 0 && (!level || level === "NOT_STARTED"));
  const tone = isMastered
    ? "bg-emerald-500"
    : isUnstarted
      ? "bg-ink-subtle/40"
      : "bg-amber-500";
  return (
    <span
      className={cn("mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full", tone)}
      aria-hidden
    />
  );
}

function masteryCopy(score: number, level: string | null): string {
  if (level === "MASTERED" || score >= MASTERY_DRILLED_PCT) return "Mastered";
  if (
    level === "NOT_STARTED" ||
    (score === 0 && (!level || level === "NOT_STARTED"))
  ) {
    return "Not started";
  }
  return `${Math.round(score)}% mastery`;
}

// ─── Chrome ─────────────────────────────────────────────────────

function Card({ children }: { children: React.ReactNode }) {
  return (
    <section
      className={cn(
        "rounded-card border border-momentum/30 bg-momentum/5",
        "px-5 py-5 sm:px-6 sm:py-6",
      )}
      data-testid="exam-runway-phase-card"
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

function BackLink() {
  return (
    <Link
      href="/student/today"
      className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
    >
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
      Today
    </Link>
  );
}

function NotFound({
  reason,
}: {
  reason: "not_found" | "not_enrolled" | "expired";
}) {
  const headline =
    reason === "expired"
      ? "This exam has already passed."
      : reason === "not_enrolled"
        ? "You aren't enrolled in this course."
        : "We can't find this exam.";
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-start px-5 py-10 sm:px-6">
      <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-muted">
        Exam runway
      </p>
      <h1 className="mb-3 text-[var(--type-h2)] font-semibold leading-tight text-ink">
        {headline}
      </h1>
      <p className="text-sm leading-relaxed text-ink-muted">
        Head back to{" "}
        <Link
          href="/student/today"
          className="font-semibold text-ink underline"
        >
          Today
        </Link>{" "}
        for what's actually next.
      </p>
    </main>
  );
}

// ─── Pure helpers ───────────────────────────────────────────────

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

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
