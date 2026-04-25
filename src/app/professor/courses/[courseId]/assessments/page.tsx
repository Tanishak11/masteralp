"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, ClipboardList, Loader2, ArrowRight, AlertCircle, RefreshCcw } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/layout/empty-state";
import Link from "next/link";

interface Assessment {
  id: string;
  title: string;
  type: string;
  status: string;
  totalPoints: number;
  createdAt: string;
  _count: { questions: number; attempts: number };
}

export default function CourseAssessmentsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [refreshKey, setRefreshKey] = useState(0);
  const loadAssessments = useCallback(() => setRefreshKey((k) => k + 1), []);

  useEffect(() => {
    let active = true;
    if (refreshKey > 0) {
      // User-triggered reload — flip back into loading state. Intentional
      // synchronous state update; not a cascading render risk.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoading(true);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(false);
    }
    fetch(`/api/courses/${courseId}/assessments`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => { if (active) setAssessments(data.assessments); })
      .catch(() => {
        if (active) {
          setError(true);
          toast.error("Failed to load assessments");
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [courseId, refreshKey]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-4 w-64" />
          </div>
          <Skeleton className="h-10 w-40" />
        </div>
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10">
          <AlertCircle className="h-6 w-6 text-destructive" />
        </div>
        <div>
          <h3 className="font-medium mb-1">Failed to load assessments</h3>
          <p className="text-sm text-muted-foreground">Something went wrong. Please try again.</p>
        </div>
        <Button variant="outline" onClick={loadAssessments}>
          <RefreshCcw className="mr-2 h-4 w-4" />
          Retry
        </Button>
      </div>
    );
  }

  const typeColors: Record<string, string> = {
    QUIZ: "bg-info/10 text-info border-info/30",
    EXAM: "bg-purple-50 text-purple-700 border-purple-200",
    BENCHMARK: "bg-warning/10 text-warning border-warning/30",
  };

  return (
    <>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-semibold">Assessments</h2>
          <p className="text-sm text-muted-foreground">
            Create and manage quizzes, exams, and benchmarks.
          </p>
        </div>
        <Link href={`/professor/courses/${courseId}/assessments/new`}>
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            New Assessment
          </Button>
        </Link>
      </div>

      {assessments.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={ClipboardList}
              title="No assessments yet"
              description="Create your first assessment to start evaluating student learning."
              action={{ label: "Create assessment", href: `/professor/courses/${courseId}/assessments/new` }}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {assessments.map((a) => (
            <Link
              key={a.id}
              href={`/professor/courses/${courseId}/assessments/${a.id}`}
            >
              <Card className="hover:shadow-md transition-all cursor-pointer group">
                <CardContent className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="font-medium group-hover:text-primary transition-colors">
                          {a.title}
                        </h3>
                        <Badge className={typeColors[a.type] || ""} variant="outline">
                          {a.type.toLowerCase()}
                        </Badge>
                        <Badge
                          variant={
                            a.status === "PUBLISHED"
                              ? "default"
                              : a.status === "DRAFT"
                              ? "secondary"
                              : "outline"
                          }
                        >
                          {a.status.toLowerCase()}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {a._count.questions} questions · {a._count.attempts}{" "}
                        attempts · {a.totalPoints} points
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

    </>
  );
}
