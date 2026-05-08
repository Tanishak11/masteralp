import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getTutorAgent } from "@/lib/agents/definitions/tutors";
import { AtlasMascot } from "@/components/mascot/AtlasMascot";
import { HomeworkClient } from "@/components/features/mastery-path/homework/HomeworkClient";
import { TutorChat } from "@/components/features/mastery-path/tutor/TutorChat";
import { CramMode } from "@/components/features/tutor/modes/CramMode";
import { ExplainMode } from "@/components/features/tutor/modes/ExplainMode";
import { GuideMode } from "@/components/features/tutor/modes/GuideMode";
import { LostMode } from "@/components/features/tutor/modes/LostMode";
import { QuizMode } from "@/components/features/tutor/modes/QuizMode";
import { buildKnowledgeMap } from "@/lib/services/knowledge-map-builder";
import { WorkAnalysisHistoryStrip } from "@/components/features/vision/WorkAnalysisHistoryStrip";
import { getWorkAnalysisHistory } from "@/lib/services/work-analysis/history";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ courseId: string; mode: string }> };

/**
 * Tutor mode router.
 *
 * Each mode rents a structured surface tuned to its job rather than
 * forcing every mode through the same chat. Modes with a structured
 * surface dispatch to it directly; the master tutor surface uses the
 * shared `TutorChat` streaming UI because it intentionally IS open chat.
 *
 * Today's lineup:
 *   - master   → grounded chat with artifact-creation tools (TutorChat)
 *   - homework → photo+step analyzer (HomeworkClient + history strip)
 *   - quiz     → 5-question MCQ drill (QuizMode)
 *   - cram     → flashcard deck with SM-2 review (CramMode)
 *   - explain  → grounded structured explanation (ExplainMode)
 *   - lost     → diagnostic prereq-walkback (LostMode)
 *   - guide    → long-form study guide with .md download (GuideMode)
 *
 * The bare `TutorChat` fallback at the bottom remains available for any
 * unknown experimental mode key.
 */
export default async function TutorModePage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId, mode } = await params;
  const agent = getTutorAgent(mode);
  if (!agent) notFound();

  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: {
      courseId: true,
      course: { select: { code: true } },
    },
  });
  if (!enrollment) notFound();

  if (mode === "master") {
    return (
      <div className="space-y-4">
        <header>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Tutor · {enrollment.course.code}
          </p>
          <h1 className="page-title">Ask Atlas</h1>
        </header>
        <TutorChat
          mode="master"
          agentLabel={agent.label}
          courseId={enrollment.courseId}
        />
      </div>
    );
  }

  if (mode === "homework") {
    return (
      <HomeworkMode
        courseId={enrollment.courseId}
        courseCode={enrollment.course.code}
        studentId={session.user.id}
        agentLabel={agent.label}
      />
    );
  }

  if (
    mode === "quiz" ||
    mode === "cram" ||
    mode === "explain" ||
    mode === "guide"
  ) {
    return (
      <ConceptDrivenModeWrapper
        mode={mode}
        courseId={enrollment.courseId}
        agentLabel={agent.label}
      />
    );
  }

  if (mode === "lost") {
    return (
      <LostModeWrapper
        courseId={enrollment.courseId}
        studentId={session.user.id}
        agentLabel={agent.label}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div>
        <h1 className="text-xl font-semibold">{agent.label}</h1>
      </div>
      <TutorChat mode={mode} agentLabel={agent.label} courseId={enrollment.courseId} />
    </div>
  );
}

async function LostModeWrapper({
  courseId,
  studentId,
  agentLabel,
}: {
  courseId: string;
  studentId: string;
  agentLabel: string;
}) {
  let data;
  try {
    data = await buildKnowledgeMap({ studentId, courseId });
  } catch (err) {
    logger.error("/tutor/lost: knowledge-map build failed", {
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
    return (
      <div className="space-y-4">
        <header>
          <h1 className="text-xl font-semibold">{agentLabel}</h1>
        </header>
        <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          Atlas couldn&apos;t build the concept map this time. Refresh in a
          moment.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold">{agentLabel}</h1>
      </header>
      <LostMode courseId={courseId} data={data} />
    </div>
  );
}

async function ConceptDrivenModeWrapper({
  mode,
  courseId,
  agentLabel,
}: {
  mode: "quiz" | "cram" | "explain" | "guide";
  courseId: string;
  agentLabel: string;
}) {
  const concepts = await db.concept.findMany({
    where: { courseId },
    select: { id: true, name: true },
    orderBy: { sortOrder: "asc" },
  });

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-semibold">{agentLabel}</h1>
      </header>
      {mode === "quiz" ? (
        <QuizMode courseId={courseId} concepts={concepts} />
      ) : mode === "cram" ? (
        <CramMode courseId={courseId} concepts={concepts} />
      ) : mode === "explain" ? (
        <ExplainMode courseId={courseId} concepts={concepts} />
      ) : (
        <GuideMode courseId={courseId} concepts={concepts} />
      )}
    </div>
  );
}

async function HomeworkMode({
  courseId,
  courseCode,
  studentId,
  agentLabel,
}: {
  courseId: string;
  courseCode: string;
  studentId: string;
  agentLabel: string;
}) {
  let concepts: Array<{ id: string; name: string }> = [];
  let history: Awaited<ReturnType<typeof getWorkAnalysisHistory>> = [];
  try {
    [concepts, history] = await Promise.all([
      db.concept.findMany({
        where: { courseId },
        select: { id: true, name: true },
        orderBy: { sortOrder: "asc" },
      }),
      getWorkAnalysisHistory({ studentId, courseId, limit: 12 }),
    ]);
  } catch (err) {
    logger.warn("/tutor/homework: read failed; rendering empty state", {
      courseId,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return (
    <div className="space-y-6">
      <header className="rounded-pebble border border-border bg-card p-6 shadow-depth-2 flex items-start gap-4">
        <AtlasMascot pose="focused" size={64} accessory="magnifier" animate />
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            {agentLabel} · {courseCode}
          </p>
          <h1 className="page-title">Atlas reads your work line by line</h1>
          <p className="mt-1 text-sm text-ink-muted max-w-2xl">
            Snap a photo of each problem you tried. Atlas extracts the
            steps, tags each one with a concept, and surfaces wrong steps
            with a fix you can drill into. Past analyses live below.
          </p>
        </div>
      </header>

      <HomeworkClient courseId={courseId} concepts={concepts} />

      <WorkAnalysisHistoryStrip items={history} />
    </div>
  );
}
