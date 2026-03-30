"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Plus, ClipboardList, Loader2, ArrowRight } from "lucide-react";
import { toast } from "sonner";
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
  const router = useRouter();
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);

  const fetchAssessments = useCallback(async () => {
    const res = await fetch(`/api/courses/${courseId}/assessments`);
    if (res.ok) {
      const data = await res.json();
      setAssessments(data.assessments);
    }
    setLoading(false);
  }, [courseId]);

  useEffect(() => {
    fetchAssessments();
  }, [fetchAssessments]);

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreating(true);

    const formData = new FormData(e.currentTarget);

    const res = await fetch(`/api/courses/${courseId}/assessments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: formData.get("title"),
        type: formData.get("type"),
        timeLimit: formData.get("timeLimit")
          ? Number(formData.get("timeLimit"))
          : undefined,
      }),
    });

    if (res.ok) {
      const { assessment } = await res.json();
      toast.success("Assessment created");
      router.push(
        `/professor/courses/${courseId}/assessments/${assessment.id}`
      );
    } else {
      toast.error("Failed to create assessment");
      setCreating(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const typeColors: Record<string, string> = {
    QUIZ: "bg-blue-50 text-blue-700 border-blue-200",
    EXAM: "bg-purple-50 text-purple-700 border-purple-200",
    BENCHMARK: "bg-amber-50 text-amber-700 border-amber-200",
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
        <Button onClick={() => setShowCreate(true)}>
          <Plus className="mr-2 h-4 w-4" />
          New Assessment
        </Button>
      </div>

      {assessments.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="h-12 w-12 rounded-xl bg-zinc-100 flex items-center justify-center mb-4">
              <ClipboardList className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="text-lg font-medium mb-1">No assessments yet</h3>
            <p className="text-muted-foreground text-sm mb-6 text-center max-w-sm">
              Create your first assessment to start evaluating student learning.
            </p>
            <Button onClick={() => setShowCreate(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Create assessment
            </Button>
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
                <CardContent className="flex items-center justify-between py-4">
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

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Assessment</DialogTitle>
            <DialogDescription>
              Choose a type and give it a name. You&apos;ll add questions next.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-2">
              <Label>Title</Label>
              <Input
                name="title"
                placeholder="Midterm Exam"
                required
                className="h-11"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label>Type</Label>
              <Select name="type" defaultValue="QUIZ">
                <SelectTrigger className="h-11">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="QUIZ">Quiz</SelectItem>
                  <SelectItem value="EXAM">Exam</SelectItem>
                  <SelectItem value="BENCHMARK">Benchmark</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Time limit (minutes, optional)</Label>
              <Input
                name="timeLimit"
                type="number"
                placeholder="60"
                className="h-11"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setShowCreate(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                Create
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
