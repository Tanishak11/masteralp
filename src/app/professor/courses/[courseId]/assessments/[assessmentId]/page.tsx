"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Loader2, Plus, Send, Clock, HelpCircle, Settings2, Trash2, BarChart3, Upload, Download, Sparkles, FileText, AlertTriangle } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { QuestionEditor } from "@/components/features/assessments/question-editor";
import { QuestionCard } from "@/components/features/assessments/question-card";
import { QuestionImportDialog } from "@/components/features/assessments/question-import-dialog";
import { AssessmentQuickStats } from "@/components/features/assessments/assessment-quick-stats";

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

interface GenerationConfig {
  generationStatus: string;
  sourceAttribution?: string[];
  coverageAnalysis?: { level: string; coveredTopics: string[]; uncoveredTopics: string[] };
  generationResult?: {
    generationSummary?: string;
    designRationale?: string;
    warnings?: string[];
    topicDistribution?: Record<string, number>;
    difficultyDistribution?: Record<string, number>;
  };
  professorGuidance?: Record<string, unknown>;
  policyRules?: Record<string, unknown>;
  generatedAt?: string;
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
  generationConfig?: GenerationConfig | null;
}

export default function AssessmentDetailPage() {
  const { courseId, assessmentId } = useParams<{
    courseId: string;
    assessmentId: string;
  }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: assessmentData, isLoading: loading } = useQuery({
    queryKey: ["assessment", courseId, assessmentId],
    queryFn: async () => {
      const res = await fetch(`/api/courses/${courseId}/assessments/${assessmentId}`);
      if (!res.ok) return null;
      return res.json() as Promise<{ assessment: Assessment }>;
    },
  });
  const assessment = assessmentData?.assessment ?? null;
  function fetchAssessment() {
    queryClient.invalidateQueries({ queryKey: ["assessment", courseId, assessmentId] });
  }
  const [showEditor, setShowEditor] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [closing, setClosing] = useState(false);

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

  async function handleUnpublish() {
    setUnpublishing(true);
    const res = await fetch(`/api/courses/${courseId}/assessments/${assessmentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "DRAFT" }),
    });
    if (res.ok) {
      toast.success("Assessment reverted to draft");
      fetchAssessment();
    } else {
      toast.error("Failed to unpublish");
    }
    setUnpublishing(false);
  }

  async function handleClose() {
    setClosing(true);
    const res = await fetch(`/api/courses/${courseId}/assessments/${assessmentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "CLOSED" }),
    });
    if (res.ok) {
      toast.success("Assessment closed — no new attempts allowed");
      fetchAssessment();
    } else {
      toast.error("Failed to close assessment");
    }
    setClosing(false);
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
          {assessment._count.attempts > 0 && (
            <>
              <Link href={`/professor/courses/${courseId}/assessments/${assessmentId}/submissions`}>
                <Button variant="outline" size="sm">
                  <BarChart3 className="mr-2 h-4 w-4" />
                  Submissions
                </Button>
              </Link>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  window.location.href = `/api/courses/${courseId}/assessments/${assessmentId}/export`;
                }}
              >
                <Download className="mr-2 h-4 w-4" />
                Export CSV
              </Button>
            </>
          )}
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
          {assessment.status === "PUBLISHED" && (
            <>
              <Button variant="outline" size="sm" onClick={handleUnpublish} disabled={unpublishing}>
                {unpublishing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Revert to draft
              </Button>
              <Button variant="secondary" size="sm" onClick={handleClose} disabled={closing}>
                {closing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Close
              </Button>
            </>
          )}
          {assessment.status === "CLOSED" && (
            <Button variant="outline" size="sm" onClick={handlePublish} disabled={publishing}>
              {publishing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              Republish
            </Button>
          )}
        </div>
      </div>

      <Separator />

      {assessment.generationConfig?.generationStatus === "COMPLETED" && (
        <Card className="border-violet-200 dark:border-violet-800 bg-gradient-to-r from-violet-50/50 to-indigo-50/50 dark:from-violet-950/20 dark:to-indigo-950/20">
          <CardContent className="py-4">
            <div className="flex items-start gap-3">
              <div className="h-8 w-8 rounded-lg bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center shrink-0">
                <Sparkles className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <p className="text-sm font-medium text-violet-900 dark:text-violet-200">
                  AI-generated assessment
                </p>
                {assessment.generationConfig.generationResult?.generationSummary && (
                  <p className="text-xs text-violet-700 dark:text-violet-300">
                    {assessment.generationConfig.generationResult.generationSummary}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {assessment.generationConfig.sourceAttribution?.map((src, i) => (
                    <Badge key={i} variant="secondary" className="text-[10px] gap-1 bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300">
                      <FileText className="h-2.5 w-2.5" />
                      {src}
                    </Badge>
                  ))}
                </div>
                {assessment.generationConfig.generationResult?.designRationale && (
                  <p className="text-xs text-muted-foreground italic">
                    {assessment.generationConfig.generationResult.designRationale}
                  </p>
                )}
                {assessment.generationConfig.generationResult?.warnings && assessment.generationConfig.generationResult.warnings.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {assessment.generationConfig.generationResult.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                        <span className="text-xs">{w}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {assessment._count.attempts > 0 && (
        <AssessmentQuickStats courseId={courseId} assessmentId={assessmentId} />
      )}

      <div className="flex items-center justify-between">
        <h3 className="font-medium">Questions</h3>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowImport(true)}
          >
            <Upload className="mr-2 h-4 w-4" />
            Import
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowEditor(!showEditor)}
          >
            <Plus className="mr-2 h-4 w-4" />
            Add question
          </Button>
        </div>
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
            <div className="h-12 w-12 rounded-xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mb-4">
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
            <QuestionCard
              key={question.id}
              question={question}
              index={index}
              courseId={courseId}
              assessmentId={assessmentId}
              editable
              onUpdated={fetchAssessment}
              onDeleted={fetchAssessment}
            />
          ))}
        </div>
      )}

      <QuestionImportDialog
        courseId={courseId}
        assessmentId={assessmentId}
        open={showImport}
        onOpenChange={setShowImport}
        onImported={fetchAssessment}
      />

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
