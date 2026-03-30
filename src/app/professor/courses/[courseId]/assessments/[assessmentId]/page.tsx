"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Loader2, Plus, Send, Clock, HelpCircle, Settings2, Trash2 } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { QuestionEditor } from "@/components/features/assessments/question-editor";
import { QuestionCard } from "@/components/features/assessments/question-card";

interface Question {
  id: string;
  type: string;
  prompt: string;
  points: number;
  difficulty: string;
  explanation?: string;
  answerKey?: unknown;
  options?: unknown;
  sortOrder: number;
  topics: { topic: { id: string; name: string } }[];
  concepts: { concept: { id: string; name: string } }[];
  chapters: { chapter: { id: string; name: string } }[];
  objectives: { learningObjective: { id: string; code: string; description: string } }[];
}

interface Assessment {
  id: string;
  title: string;
  type: string;
  status: string;
  instructions?: string;
  timeLimit?: number;
  totalPoints: number;
  questions: Question[];
  _count: { attempts: number };
  policy: Record<string, unknown> | null;
}

export default function AssessmentDetailPage() {
  const { courseId, assessmentId } = useParams<{
    courseId: string;
    assessmentId: string;
  }>();
  const router = useRouter();
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [loading, setLoading] = useState(true);
  const [showEditor, setShowEditor] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchAssessment = useCallback(async () => {
    const res = await fetch(
      `/api/courses/${courseId}/assessments/${assessmentId}`
    );
    if (res.ok) {
      const data = await res.json();
      setAssessment(data.assessment);
    }
    setLoading(false);
  }, [courseId, assessmentId]);

  useEffect(() => {
    fetchAssessment();
  }, [fetchAssessment]);

  async function handlePublish() {
    if (!assessment) return;
    if (assessment.questions.length === 0) {
      toast.error("Add at least one question before publishing");
      return;
    }
    setPublishing(true);

    const res = await fetch(
      `/api/courses/${courseId}/assessments/${assessmentId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "PUBLISHED" }),
      }
    );

    if (res.ok) {
      toast.success("Assessment published");
      fetchAssessment();
    } else {
      toast.error("Failed to publish");
    }
    setPublishing(false);
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/assessments/${assessmentId}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        toast.success("Assessment deleted");
        router.push(`/professor/courses/${courseId}/assessments`);
      } else {
        const data = await res.json();
        toast.error(data.error || "Failed to delete assessment");
        setDeleting(false);
        setShowDeleteDialog(false);
      }
    } catch {
      toast.error("Something went wrong");
      setDeleting(false);
      setShowDeleteDialog(false);
    }
  }

  if (loading || !assessment) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const totalPoints = assessment.questions.reduce(
    (sum, q) => sum + q.points,
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-lg font-semibold">{assessment.title}</h2>
            <Badge
              variant={
                assessment.status === "PUBLISHED"
                  ? "default"
                  : assessment.status === "DRAFT"
                  ? "secondary"
                  : "outline"
              }
            >
              {assessment.status.toLowerCase()}
            </Badge>
          </div>
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <HelpCircle className="h-3.5 w-3.5" />
              {assessment.questions.length} questions
            </span>
            <span>{totalPoints} points</span>
            {assessment.timeLimit && (
              <span className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {assessment.timeLimit} min
              </span>
            )}
            <span>{assessment._count.attempts} attempts</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="text-destructive hover:text-destructive hover:bg-destructive/10"
            onClick={() => setShowDeleteDialog(true)}
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Delete
          </Button>
          <Link href={`/professor/courses/${courseId}/assessments/${assessmentId}/policy`}>
            <Button variant="outline" size="sm">
              <Settings2 className="mr-2 h-4 w-4" />
              Policy
            </Button>
          </Link>
          {assessment.status === "DRAFT" && (
            <Button onClick={handlePublish} disabled={publishing}>
              {publishing ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-2 h-4 w-4" />
              )}
              Publish
            </Button>
          )}
        </div>
      </div>

      <Separator />

      <div className="flex items-center justify-between">
        <h3 className="font-medium">Questions</h3>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowEditor(!showEditor)}
        >
          <Plus className="mr-2 h-4 w-4" />
          Add Question
        </Button>
      </div>

      {showEditor && (
        <Card className="border-primary/20">
          <CardHeader>
            <CardTitle className="text-base">New Question</CardTitle>
          </CardHeader>
          <CardContent>
            <QuestionEditor
              courseId={courseId}
              assessmentId={assessmentId}
              onSaved={() => {
                setShowEditor(false);
                fetchAssessment();
              }}
              onCancel={() => setShowEditor(false)}
            />
          </CardContent>
        </Card>
      )}

      {assessment.questions.length === 0 && !showEditor ? (
        <Card>
          <CardContent className="flex flex-col items-center py-12">
            <div className="h-12 w-12 rounded-xl bg-zinc-100 flex items-center justify-center mb-4">
              <HelpCircle className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="font-medium mb-1">No questions yet</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Add questions to build your assessment.
            </p>
            <Button onClick={() => setShowEditor(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Add your first question
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {assessment.questions.map((question, index) => (
            <QuestionCard key={question.id} question={question} index={index} />
          ))}
        </div>
      )}

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete assessment</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete &ldquo;{assessment.title}&rdquo; and
              all its questions, attempts, and related data. This action cannot
              be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
