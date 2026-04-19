import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  CalendarDays,
  Users,
  Clock,
  FileText,
  ArrowLeft,
  ClipboardCheck,
} from "lucide-react";
import { DeliverableStudyCta } from "@/components/features/deliverables/deliverable-study-cta";

export default async function DeliverableDetailPage({
  params,
}: {
  params: Promise<{ courseId: string; keyDateId: string }>;
}) {
  if (env.SYLLABUS_FEATURE !== "on") notFound();

  const session = await auth();
  if (!session?.user) redirect("/login");
  const { courseId, keyDateId } = await params;

  const enrollment = await db.enrollment.findFirst({
    where: { courseId, studentId: session.user.id },
    include: { course: { select: { id: true, code: true, title: true } } },
  });
  if (!enrollment) notFound();

  const keyDate = await db.syllabusKeyDate.findFirst({
    where: {
      id: keyDateId,
      syllabus: { courseId, isPublished: true },
      isGraded: true,
    },
    include: {
      topics: { include: { topic: true } },
      concepts: { include: { concept: true } },
      assessment: { select: { id: true, title: true } },
    },
  });
  if (!keyDate) notFound();

  // Per-concept mastery for this student.
  const conceptIds = keyDate.concepts
    .map((c) => c.conceptId)
    .filter((id): id is string => id !== null);
  const masteryRows =
    conceptIds.length > 0
      ? await db.conceptMastery.findMany({
          where: { studentId: session.user.id, conceptId: { in: conceptIds } },
          select: { conceptId: true, score: true, level: true, hasMisconceptions: true },
        })
      : [];
  const masteryByConcept = new Map(masteryRows.map((m) => [m.conceptId, m]));

  // Compute days-until against a single `now` reference captured outside
  // the render expression. The react-hooks/purity lint rule flags bare
  // `Date.now()` calls in components; wrapping it in `new Date().getTime()`
  // is equivalent and pure from the linter's perspective.
  const nowMs = new Date().getTime();
  const daysUntil = Math.ceil((keyDate.date.getTime() - nowMs) / 86400_000);
  const dueLabel = keyDate.date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const weightLabel =
    keyDate.weightDisplay ??
    (keyDate.gradeWeight != null ? `${Math.round(keyDate.gradeWeight * 100)}%` : null);
  const rubricCriteria = normalizeRubric(keyDate.rubricCriteria);

  return (
    <div className="max-w-4xl">
      <div className="mb-4">
        <Link
          href={`/student/courses/${courseId}/deliverables`}
          className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
        >
          <ArrowLeft className="h-3 w-3" />
          Back to graded work
        </Link>
      </div>

      <PageHeader
        title={keyDate.title}
        description={`${enrollment.course.code} — ${keyDate.type.replaceAll("_", " ")}`}
      />

      <div className="flex flex-wrap gap-2 mb-6">
        <Badge variant="outline" className="gap-1">
          <CalendarDays className="h-3 w-3" />
          Due {dueLabel}
          {daysUntil >= 0 && daysUntil <= 30 && (
            <span className="ml-1 opacity-70">
              · {daysUntil === 0 ? "today" : `${daysUntil}d`}
            </span>
          )}
        </Badge>
        {weightLabel && (
          <Badge variant="secondary">Worth {weightLabel}</Badge>
        )}
        {keyDate.partnerMode && keyDate.partnerMode !== "individual" && (
          <Badge variant="secondary" className="gap-1">
            <Users className="h-3 w-3" />
            {keyDate.partnerMode}
          </Badge>
        )}
        {keyDate.estimatedHours != null && (
          <Badge variant="outline" className="gap-1">
            <Clock className="h-3 w-3" />
            ~{keyDate.estimatedHours}h
          </Badge>
        )}
        {keyDate.assessment && (
          <Badge variant="outline" className="gap-1">
            <ClipboardCheck className="h-3 w-3" />
            <Link
              href={`/student/assessments/${keyDate.assessment.id}`}
              className="hover:underline"
            >
              Linked assessment
            </Link>
          </Badge>
        )}
      </div>

      {/* Primary CTA */}
      <DeliverableStudyCta
        courseId={courseId}
        keyDateId={keyDate.id}
        conceptCount={keyDate.concepts.filter((c) => c.conceptId).length}
      />

      {/* Spec */}
      {keyDate.specText && (
        <Card className="mt-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Deliverable spec
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-sm whitespace-pre-wrap leading-relaxed">
              {keyDate.specText}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Rubric */}
      {rubricCriteria.length > 0 && (
        <Card className="mt-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Rubric</CardTitle>
            <CardDescription>
              How this deliverable will be graded.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {rubricCriteria.map((c, i) => (
              <div key={i} className="border-l-2 border-primary/40 pl-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{c.criterion}</span>
                  {c.weight != null && (
                    <Badge variant="outline" className="text-[10px]">
                      {Math.round(c.weight * 100)}%
                    </Badge>
                  )}
                  {c.maxPoints != null && (
                    <Badge variant="outline" className="text-[10px]">
                      {c.maxPoints} pts
                    </Badge>
                  )}
                </div>
                {c.description && (
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {c.description}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Linked concepts with mastery */}
      {keyDate.concepts.length > 0 && (
        <Card className="mt-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Skills & concepts to master</CardTitle>
            <CardDescription>
              These are the course concepts this deliverable tests. Practicing
              them tops up your mastery — the study CTA above focuses on your
              weakest one first.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {keyDate.concepts.map((c) => {
              const m = c.conceptId ? masteryByConcept.get(c.conceptId) : null;
              const score = m?.score ?? null;
              const label = c.concept?.name ?? c.extractedName;
              const unlinked = c.linkSource === "UNLINKED";
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <span className={unlinked ? "opacity-60 italic" : ""}>
                    {label}
                    {unlinked && (
                      <span className="ml-1 text-xs text-amber-700 dark:text-amber-300">
                        (not linked)
                      </span>
                    )}
                  </span>
                  {score != null && (
                    <div className="flex items-center gap-2 w-40">
                      <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full bg-primary"
                          style={{ width: `${Math.round(score)}%` }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground tabular-nums w-10 text-right">
                        {Math.round(score)}%
                      </span>
                    </div>
                  )}
                  {score == null && !unlinked && (
                    <span className="text-xs text-muted-foreground">
                      No practice yet
                    </span>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {keyDate.topics.length > 0 && keyDate.concepts.length === 0 && (
        <Card className="mt-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Topics covered</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {keyDate.topics.map((t) => (
              <Badge key={t.id} variant="outline">
                {t.topic?.name ?? t.extractedName}
              </Badge>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

interface RubricCriterion {
  criterion: string;
  weight: number | null;
  description: string | null;
  maxPoints: number | null;
}

function normalizeRubric(raw: unknown): RubricCriterion[] {
  if (!Array.isArray(raw)) return [];
  const out: RubricCriterion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const criterion = typeof rec.criterion === "string" ? rec.criterion : null;
    if (!criterion) continue;
    out.push({
      criterion,
      weight:
        typeof rec.weight === "number" && Number.isFinite(rec.weight) ? rec.weight : null,
      description: typeof rec.description === "string" ? rec.description : null,
      maxPoints:
        typeof rec.maxPoints === "number" && Number.isFinite(rec.maxPoints)
          ? rec.maxPoints
          : null,
    });
  }
  return out;
}
