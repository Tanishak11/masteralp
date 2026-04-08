import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Users, TrendingUp, AlertTriangle } from "lucide-react";

export default async function CompareStudentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId } = await params;
  const resolvedSearch = await searchParams;

  const course = await db.course.findFirst({
    where: { id: courseId, professorId: session.user.id },
    select: { id: true, title: true, code: true },
  });

  if (!course) notFound();

  const studentAId = String(resolvedSearch.a ?? "");
  const studentBId = String(resolvedSearch.b ?? "");

  const enrollments = await db.enrollment.findMany({
    where: { courseId },
    include: { student: { select: { id: true, name: true, email: true } } },
    orderBy: { student: { name: "asc" } },
  });

  if (!studentAId || !studentBId) {
    return (
      <>
        <PageHeader
          title="Compare Students"
          description="Select two students to compare their performance."
        />
        <Card>
          <CardContent className="py-8">
            <form method="GET" className="space-y-4 max-w-md mx-auto">
              <div>
                <label className="text-sm font-medium mb-1 block">Student A</label>
                <select name="a" defaultValue="" className="w-full rounded-md border bg-background px-3 py-2 text-sm">
                  <option value="">Select student...</option>
                  {enrollments.map((e) => (
                    <option key={e.student.id} value={e.student.id}>{e.student.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Student B</label>
                <select name="b" defaultValue="" className="w-full rounded-md border bg-background px-3 py-2 text-sm">
                  <option value="">Select student...</option>
                  {enrollments.map((e) => (
                    <option key={e.student.id} value={e.student.id}>{e.student.name}</option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                Compare
              </button>
            </form>
          </CardContent>
        </Card>
      </>
    );
  }

  const [studentA, studentB] = await Promise.all([
    loadStudentData(courseId, studentAId),
    loadStudentData(courseId, studentBId),
  ]);

  if (!studentA || !studentB) notFound();

  const metrics = [
    { label: "Average score", a: studentA.avgScore, b: studentB.avgScore, format: (v: number | null) => v != null ? `${Math.round(v)}%` : "—" },
    { label: "Assessments taken", a: studentA.attemptCount, b: studentB.attemptCount, format: (v: number | null) => String(v ?? 0) },
    { label: "Mastered concepts", a: studentA.masteredCount, b: studentB.masteredCount, format: (v: number | null) => String(v ?? 0) },
    { label: "Misconceptions", a: studentA.misconceptionCount, b: studentB.misconceptionCount, format: (v: number | null) => String(v ?? 0) },
    { label: "Current streak", a: studentA.streak, b: studentB.streak, format: (v: number | null) => `${v ?? 0} days` },
  ];

  return (
    <>
      <PageHeader
        title="Compare Students"
        description={`${studentA.name} vs ${studentB.name}`}
      />

      <div className="grid grid-cols-3 gap-4 mb-6">
        <Card className="text-center">
          <CardContent className="pt-6">
            <div className="h-12 w-12 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center mx-auto mb-2">
              <Users className="h-5 w-5 text-blue-600" />
            </div>
            <p className="font-semibold text-sm">{studentA.name}</p>
            <p className="text-xs text-muted-foreground">{studentA.email}</p>
          </CardContent>
        </Card>

        <div className="flex items-center justify-center">
          <Badge variant="outline" className="text-lg px-4 py-2">VS</Badge>
        </div>

        <Card className="text-center">
          <CardContent className="pt-6">
            <div className="h-12 w-12 rounded-full bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center mx-auto mb-2">
              <Users className="h-5 w-5 text-purple-600" />
            </div>
            <p className="font-semibold text-sm">{studentB.name}</p>
            <p className="text-xs text-muted-foreground">{studentB.email}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base font-medium flex items-center gap-2">
            <TrendingUp className="h-4 w-4" />
            Performance comparison
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-1">
            {metrics.map((m) => {
              const aVal = m.a ?? 0;
              const bVal = m.b ?? 0;
              const lowerIsBetter = m.label === "Misconceptions";
              const winner = lowerIsBetter
                ? (aVal < bVal ? "a" : bVal < aVal ? "b" : null)
                : (aVal > bVal ? "a" : bVal > aVal ? "b" : null);
              return (
                <div key={m.label} className="grid grid-cols-3 gap-4 py-3 border-b last:border-0 items-center text-sm">
                  <div className={`text-right font-semibold tabular-nums ${winner === "a" ? "text-green-600" : ""}`}>
                    {m.format(m.a)}
                  </div>
                  <div className="text-center text-muted-foreground text-xs">{m.label}</div>
                  <div className={`font-semibold tabular-nums ${winner === "b" ? "text-green-600" : ""}`}>
                    {m.format(m.b)}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {(studentA.weakConcepts.length > 0 || studentB.weakConcepts.length > 0) && (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Weak areas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-6">
              <div>
                <p className="text-xs text-muted-foreground mb-2">{studentA.name}</p>
                {studentA.weakConcepts.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {studentA.weakConcepts.map((c) => (
                      <Badge key={c} variant="outline" className="text-xs">{c}</Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">None identified</p>
                )}
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-2">{studentB.name}</p>
                {studentB.weakConcepts.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {studentB.weakConcepts.map((c) => (
                      <Badge key={c} variant="outline" className="text-xs">{c}</Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">None identified</p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}

async function loadStudentData(courseId: string, studentId: string) {
  const [user, attempts, mastery, streak] = await Promise.all([
    (await import("@/lib/db")).db.user.findUnique({
      where: { id: studentId },
      select: { id: true, name: true, email: true },
    }),
    (await import("@/lib/db")).db.assessmentAttempt.aggregate({
      where: {
        studentId,
        assessment: { courseId },
        status: "GRADED",
        percentage: { not: null },
      },
      _avg: { percentage: true },
      _count: { id: true },
    }),
    (await import("@/lib/db")).db.conceptMastery.findMany({
      where: { studentId, courseId },
      include: { concept: { select: { name: true } } },
    }),
    (await import("@/lib/db")).db.studentStreak.findFirst({
      where: { studentId, courseId },
      select: { currentStreak: true },
    }),
  ]);

  if (!user) return null;

  return {
    name: user.name,
    email: user.email,
    avgScore: attempts._avg.percentage,
    attemptCount: attempts._count.id,
    masteredCount: mastery.filter((m) => m.level === "MASTERED").length,
    misconceptionCount: mastery.filter((m) => m.hasMisconceptions).length,
    streak: streak?.currentStreak ?? 0,
    weakConcepts: mastery
      .filter((m) => m.level === "NOT_STARTED" || m.level === "MISCONCEPTION" || m.hasMisconceptions)
      .map((m) => m.concept.name),
  };
}
