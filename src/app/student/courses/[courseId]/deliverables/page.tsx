import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CalendarDays, ArrowRight, FileText, Users, ClipboardList } from "lucide-react";
import { DeliverableGradeBreakdownCard } from "@/components/features/deliverables/grade-breakdown-card";

// ───────────────────────────────────────────────────────────────────────────
//  /student/courses/[courseId]/deliverables
//
//  Upcoming graded-work timeline for the student. Merges Assessments and
//  graded SyllabusKeyDates on the published syllabus, sorted by due date.
//  Hidden when SYLLABUS_FEATURE=off.
// ───────────────────────────────────────────────────────────────────────────

export default async function DeliverablesPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  if (env.SYLLABUS_FEATURE !== "on") notFound();

  const session = await auth();
  if (!session?.user) redirect("/login");
  const { courseId } = await params;

  const enrollment = await db.enrollment.findFirst({
    where: { courseId, studentId: session.user.id },
    include: {
      course: { select: { id: true, title: true, code: true } },
    },
  });
  if (!enrollment) notFound();

  const now = new Date();
  const [assessments, keyDates, syllabus] = await Promise.all([
    db.assessment.findMany({
      where: { courseId, status: "PUBLISHED" },
      orderBy: { closesAt: "asc" },
      select: {
        id: true,
        title: true,
        type: true,
        closesAt: true,
        totalPoints: true,
      },
    }),
    db.syllabusKeyDate.findMany({
      where: {
        syllabus: { courseId, isPublished: true },
        isGraded: true,
      },
      orderBy: { date: "asc" },
      select: {
        id: true,
        type: true,
        title: true,
        date: true,
        gradeWeight: true,
        weightDisplay: true,
        partnerMode: true,
        assessmentId: true,
        _count: { select: { topics: true, concepts: true } },
      },
    }),
    db.syllabus.findUnique({
      where: { courseId },
      select: { isPublished: true, gradeBreakdown: true },
    }),
  ]);

  type Row = {
    kind: "assessment" | "keydate";
    id: string;
    title: string;
    type: string;
    dueAt: Date | null;
    gradeWeight: number | null;
    weightDisplay: string | null;
    partnerMode: string | null;
    conceptCount: number;
    href: string;
    isPast: boolean;
  };

  const assessmentIdsLinked = new Set(
    keyDates.map((k) => k.assessmentId).filter((id): id is string => id !== null)
  );

  const rows: Row[] = [];
  for (const a of assessments) {
    if (assessmentIdsLinked.has(a.id)) continue;
    rows.push({
      kind: "assessment",
      id: a.id,
      title: a.title,
      type: a.type,
      dueAt: a.closesAt,
      gradeWeight: null,
      weightDisplay: null,
      partnerMode: null,
      conceptCount: 0,
      href: `/student/assessments/${a.id}`,
      isPast: a.closesAt ? a.closesAt.getTime() < now.getTime() : false,
    });
  }
  for (const k of keyDates) {
    rows.push({
      kind: "keydate",
      id: k.id,
      title: k.title,
      type: k.type,
      dueAt: k.date,
      gradeWeight: k.gradeWeight,
      weightDisplay: k.weightDisplay,
      partnerMode: k.partnerMode,
      conceptCount: k._count.concepts,
      href: `/student/courses/${courseId}/deliverables/${k.id}`,
      isPast: k.date.getTime() < now.getTime(),
    });
  }
  rows.sort((a, b) => {
    const aT = a.dueAt?.getTime() ?? Infinity;
    const bT = b.dueAt?.getTime() ?? Infinity;
    return aT - bT;
  });

  const upcoming = rows.filter((r) => !r.isPast);
  const past = rows.filter((r) => r.isPast);

  return (
    <div className="max-w-4xl">
      <PageHeader
        title={`${enrollment.course.code} — Graded work`}
        description="Everything that affects your grade, in order of due date. Click a row to review the spec and start a focused study session."
      />

      {syllabus?.isPublished && syllabus.gradeBreakdown != null && (
        <DeliverableGradeBreakdownCard breakdown={syllabus.gradeBreakdown} />
      )}

      {upcoming.length === 0 && past.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            No graded work yet. Your professor may still be setting up the
            course. Check back later.
          </CardContent>
        </Card>
      )}

      {upcoming.length > 0 && (
        <section className="space-y-3 mb-8">
          <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
            Upcoming
          </h2>
          {upcoming.map((r) => (
            <DeliverableRowCard key={`${r.kind}-${r.id}`} row={r} />
          ))}
        </section>
      )}

      {past.length > 0 && (
        <section className="space-y-3 opacity-60">
          <h2 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
            Past
          </h2>
          {past.map((r) => (
            <DeliverableRowCard key={`${r.kind}-${r.id}`} row={r} />
          ))}
        </section>
      )}
    </div>
  );
}

function DeliverableRowCard({
  row,
}: {
  row: {
    kind: "assessment" | "keydate";
    id: string;
    title: string;
    type: string;
    dueAt: Date | null;
    gradeWeight: number | null;
    weightDisplay: string | null;
    partnerMode: string | null;
    conceptCount: number;
    href: string;
    isPast: boolean;
  };
}) {
  const typeLabel = row.type.replaceAll("_", " ");
  const Icon = row.kind === "assessment" ? ClipboardList : FileText;
  const weightLabel =
    row.weightDisplay ??
    (row.gradeWeight != null ? `${Math.round(row.gradeWeight * 100)}%` : null);
  const dueLabel = row.dueAt
    ? row.dueAt.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "No due date";

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 pb-3">
        <div className="min-w-0 flex-1">
          <CardTitle className="text-base flex items-center gap-2 flex-wrap">
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{row.title}</span>
            <Badge variant="outline" className="text-[10px]">
              {typeLabel}
            </Badge>
            {weightLabel && (
              <Badge variant="secondary" className="text-[10px]">
                {weightLabel}
              </Badge>
            )}
            {row.partnerMode && row.partnerMode !== "individual" && (
              <Badge variant="secondary" className="text-[10px]">
                <Users className="h-3 w-3 mr-1" />
                {row.partnerMode}
              </Badge>
            )}
          </CardTitle>
          <CardDescription className="flex items-center gap-3 mt-1">
            <CalendarDays className="h-3 w-3" />
            {dueLabel}
            {row.conceptCount > 0 && (
              <span className="text-xs">
                · {row.conceptCount} linked concept{row.conceptCount === 1 ? "" : "s"}
              </span>
            )}
          </CardDescription>
        </div>
        <Button asChild size="sm" variant={row.isPast ? "ghost" : "default"}>
          <Link href={row.href}>
            {row.kind === "assessment" ? "Open" : "Study"}
            <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
          </Link>
        </Button>
      </CardHeader>
    </Card>
  );
}
