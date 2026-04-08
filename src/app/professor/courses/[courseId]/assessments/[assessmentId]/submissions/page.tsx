import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { format } from "date-fns";
import {
  ArrowLeft,
  Users,
  TrendingUp,
  AlertTriangle,
  HelpCircle,
  CheckCircle2,
  Brain,
} from "lucide-react";

type Signal = "mastery" | "unstable" | "misconception" | "knowledgeGap";

function classifySignal(isCorrect: boolean | null, confidence: string | null): Signal {
  const isHigh = confidence === "HIGH" || confidence === "VERY_HIGH";
  const correct = isCorrect === true;
  if (correct && isHigh) return "mastery";
  if (correct && !isHigh) return "unstable";
  if (!correct && isHigh) return "misconception";
  return "knowledgeGap";
}

const SIGNAL_CONFIG: Record<Signal, { label: string; color: string; bgColor: string }> = {
  mastery: { label: "Confident + Correct", color: "text-green-600", bgColor: "bg-green-100" },
  unstable: { label: "Correct + Unsure", color: "text-yellow-600", bgColor: "bg-yellow-100" },
  misconception: { label: "Confident + Wrong", color: "text-red-600", bgColor: "bg-red-100" },
  knowledgeGap: { label: "Unsure + Wrong", color: "text-zinc-500", bgColor: "bg-zinc-100 dark:bg-zinc-800" },
};

export default async function AssessmentSubmissionsPage({
  params,
}: {
  params: Promise<{ courseId: string; assessmentId: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const { courseId, assessmentId } = await params;

  const assessment = await db.assessment.findFirst({
    where: { id: assessmentId, courseId, course: { professorId: session.user.id } },
    select: {
      id: true,
      title: true,
      type: true,
      _count: { select: { questions: true } },
    },
  });

  if (!assessment) notFound();

  const attempts = await db.assessmentAttempt.findMany({
    where: { assessmentId, status: "GRADED" },
    include: {
      student: { select: { id: true, name: true, email: true } },
      responses: {
        select: {
          isCorrect: true,
          confidence: true,
          awardedPoints: true,
          question: { select: { prompt: true, points: true } },
        },
      },
    },
    orderBy: { submittedAt: "desc" },
  });

  const avgScore = attempts.length > 0
    ? Math.round(attempts.reduce((s, a) => s + (a.percentage ?? 0), 0) / attempts.length)
    : null;

  const allResponses = attempts.flatMap((a) => a.responses);
  const signals: Record<Signal, number> = { mastery: 0, unstable: 0, misconception: 0, knowledgeGap: 0 };
  for (const r of allResponses) {
    signals[classifySignal(r.isCorrect, r.confidence)]++;
  }
  const totalSignals = Object.values(signals).reduce((s, n) => s + n, 0);

  const questionStats = new Map<string, { prompt: string; correct: number; total: number; misconceptions: number }>();
  for (const r of allResponses) {
    const key = r.question.prompt;
    if (!questionStats.has(key)) {
      questionStats.set(key, { prompt: key, correct: 0, total: 0, misconceptions: 0 });
    }
    const stat = questionStats.get(key)!;
    stat.total++;
    if (r.isCorrect) stat.correct++;
    if (classifySignal(r.isCorrect, r.confidence) === "misconception") stat.misconceptions++;
  }

  const sortedQuestions = [...questionStats.values()].sort(
    (a, b) => (a.correct / a.total) - (b.correct / b.total)
  );

  return (
    <>
      <div className="mb-2">
        <Link
          href={`/professor/courses/${courseId}/assessments/${assessmentId}`}
          className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to assessment
        </Link>
      </div>

      <PageHeader
        title={`Submissions: ${assessment.title}`}
        description={`${attempts.length} submissions · ${assessment._count.questions} questions`}
      />

      {/* Summary stats */}
      <div className="grid grid-cols-2 gap-3 mb-6 lg:grid-cols-4">
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center gap-2 mb-1">
              <Users className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Submissions</span>
            </div>
            <p className="text-xl font-semibold">{attempts.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center gap-2 mb-1">
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">Average score</span>
            </div>
            <p className="text-xl font-semibold">{avgScore != null ? `${avgScore}%` : "\u2014"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle className="h-4 w-4 text-red-500" />
              <span className="text-xs text-muted-foreground">Misconceptions</span>
            </div>
            <p className="text-xl font-semibold text-red-600">
              {totalSignals > 0 ? `${Math.round((signals.misconception / totalSignals) * 100)}%` : "\u2014"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <div className="flex items-center gap-2 mb-1">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span className="text-xs text-muted-foreground">True mastery</span>
            </div>
            <p className="text-xl font-semibold text-green-600">
              {totalSignals > 0 ? `${Math.round((signals.mastery / totalSignals) * 100)}%` : "\u2014"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Confidence signal breakdown */}
      {totalSignals > 0 && (
        <Card className="mb-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <Brain className="h-4 w-4" />
              Confidence signal breakdown
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {(Object.entries(signals) as [Signal, number][]).map(([key, count]) => {
                const pct = Math.round((count / totalSignals) * 100);
                const cfg = SIGNAL_CONFIG[key];
                return (
                  <div key={key} className="rounded-lg border p-3">
                    <div className="flex items-center gap-2 mb-2">
                      <div className={`h-2 w-2 rounded-full ${cfg.bgColor}`} />
                      <span className="text-xs text-muted-foreground">{cfg.label}</span>
                    </div>
                    <p className={`text-lg font-semibold ${cfg.color}`}>{pct}%</p>
                    <Progress value={pct} className="mt-1.5 h-1.5" />
                    <p className="text-xs text-muted-foreground mt-1">{count} responses</p>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Hardest questions */}
      {sortedQuestions.length > 0 && (
        <Card className="mb-6">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium flex items-center gap-2">
              <HelpCircle className="h-4 w-4" />
              Question difficulty (hardest first)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {sortedQuestions.slice(0, 10).map((q, i) => {
                const accuracy = q.total > 0 ? Math.round((q.correct / q.total) * 100) : 0;
                return (
                  <div key={i} className="flex items-center gap-3 py-2 border-b last:border-0">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm truncate">{q.prompt}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-xs text-muted-foreground">
                          {accuracy}% accuracy
                        </span>
                        {q.misconceptions > 0 && (
                          <Badge variant="destructive" className="text-xs">
                            {q.misconceptions} misconception{q.misconceptions !== 1 ? "s" : ""}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <div className="w-24 shrink-0">
                      <Progress value={accuracy} className="h-2" />
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Student submissions */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-medium">All submissions</CardTitle>
        </CardHeader>
        <CardContent>
          {attempts.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No submissions yet.
            </p>
          ) : (
            <div className="space-y-2">
              {attempts.map((attempt) => {
                const studentSignals: Record<Signal, number> = { mastery: 0, unstable: 0, misconception: 0, knowledgeGap: 0 };
                for (const r of attempt.responses) {
                  studentSignals[classifySignal(r.isCorrect, r.confidence)]++;
                }
                const studentTotal = Object.values(studentSignals).reduce((s, n) => s + n, 0);
                const miscPct = studentTotal > 0 ? Math.round((studentSignals.misconception / studentTotal) * 100) : 0;

                return (
                  <Link
                    key={attempt.id}
                    href={`/professor/courses/${courseId}/students/${attempt.student.id}`}
                    className="block"
                  >
                    <div className="flex items-center gap-3 rounded-lg border p-3 hover:bg-muted/20 transition-colors">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{attempt.student.name}</p>
                        <p className="text-xs text-muted-foreground">{attempt.student.email}</p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {miscPct > 20 && (
                          <Badge variant="destructive" className="text-xs">
                            <AlertTriangle className="mr-1 h-3 w-3" />
                            {miscPct}% misconceptions
                          </Badge>
                        )}
                        <div className="text-right">
                          <p className="text-sm font-semibold tabular-nums">
                            {Math.round(attempt.percentage ?? 0)}%
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {attempt.submittedAt ? format(attempt.submittedAt, "MMM d") : ""}
                          </p>
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
