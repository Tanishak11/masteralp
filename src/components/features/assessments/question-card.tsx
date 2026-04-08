"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Pencil, Trash2, Check, X, Loader2, GripVertical } from "lucide-react";
import { toast } from "sonner";

interface Question {
  id: string;
  type: string;
  prompt: string;
  points: number;
  difficulty: string;
  explanation?: string;
  answerKey?: unknown;
  options?: unknown;
  topics: { topic: { id: string; name: string } }[];
  concepts: { concept: { id: string; name: string } }[];
  chapters: { chapter: { id: string; name: string } }[];
  objectives: {
    learningObjective: { id: string; code: string; description: string };
  }[];
}

const typeLabels: Record<string, string> = {
  MULTIPLE_CHOICE: "Multiple Choice",
  MULTIPLE_SELECT: "Multiple Select",
  TRUE_FALSE: "True / False",
  SHORT_ANSWER: "Short Answer",
  LONG_ANSWER: "Long Answer",
};

const difficultyColors: Record<string, string> = {
  EASY: "bg-green-50 text-green-700 border-green-200",
  MEDIUM: "bg-amber-50 text-amber-700 border-amber-200",
  HARD: "bg-red-50 text-red-700 border-red-200",
};

interface Props {
  question: Question;
  index: number;
  courseId?: string;
  assessmentId?: string;
  onUpdated?: () => void;
  onDeleted?: () => void;
  editable?: boolean;
}

export function QuestionCard({
  question,
  index,
  courseId,
  assessmentId,
  onUpdated,
  onDeleted,
  editable = false,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editPrompt, setEditPrompt] = useState(question.prompt);
  const [editPoints, setEditPoints] = useState(question.points.toString());
  const [editDifficulty, setEditDifficulty] = useState(question.difficulty);
  const [editExplanation, setEditExplanation] = useState(question.explanation ?? "");

  const allTags = [
    ...question.topics.map((t) => t.topic.name),
    ...question.concepts.map((c) => c.concept.name),
    ...question.chapters.map((ch) => ch.chapter.name),
    ...question.objectives.map(
      (o) => o.learningObjective.code || o.learningObjective.description
    ),
  ];

  async function handleSave() {
    if (!courseId || !assessmentId) return;
    setSaving(true);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/assessments/${assessmentId}/questions/${question.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: editPrompt,
            points: Number(editPoints) || 1,
            difficulty: editDifficulty,
            explanation: editExplanation || undefined,
          }),
        }
      );
      if (!res.ok) throw new Error("Failed");
      toast.success("Question updated");
      setEditing(false);
      onUpdated?.();
    } catch {
      toast.error("Failed to update question");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!courseId || !assessmentId) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/assessments/${assessmentId}/questions/${question.id}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed");
      toast.success("Question deleted");
      onDeleted?.();
    } catch {
      toast.error("Failed to delete question");
    } finally {
      setDeleting(false);
    }
  }

  if (editing) {
    return (
      <Card className="border-primary/30">
        <CardContent className="py-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">
              Editing question {index + 1}
            </span>
            <div className="flex gap-1.5">
              <Button size="sm" onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Check className="mr-1.5 h-3.5 w-3.5" />}
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
          <Textarea
            value={editPrompt}
            onChange={(e) => setEditPrompt(e.target.value)}
            rows={3}
            className="text-sm"
          />
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Input
                type="number"
                value={editPoints}
                onChange={(e) => setEditPoints(e.target.value)}
                min={0.5}
                step={0.5}
                className="h-9"
              />
              <span className="text-xs text-muted-foreground">Points</span>
            </div>
            <div>
              <Select value={editDifficulty} onValueChange={(v) => setEditDifficulty(v ?? "MEDIUM")}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="EASY">Easy</SelectItem>
                  <SelectItem value="MEDIUM">Medium</SelectItem>
                  <SelectItem value="HARD">Hard</SelectItem>
                </SelectContent>
              </Select>
              <span className="text-xs text-muted-foreground">Difficulty</span>
            </div>
          </div>
          <div>
            <Textarea
              value={editExplanation}
              onChange={(e) => setEditExplanation(e.target.value)}
              placeholder="Explanation (shown after grading)"
              rows={2}
              className="text-sm"
            />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="group">
      <CardContent className="py-4">
        <div className="flex items-start gap-3">
          {editable && (
            <div className="mt-1 cursor-grab text-muted-foreground/50 hover:text-muted-foreground">
              <GripVertical className="h-4 w-4" />
            </div>
          )}
          <div className="h-8 w-8 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-sm font-medium text-zinc-600 dark:text-zinc-400 shrink-0">
            {index + 1}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="outline" className="text-xs">
                {typeLabels[question.type] || question.type}
              </Badge>
              <Badge
                variant="outline"
                className={difficultyColors[question.difficulty]}
              >
                {question.difficulty.toLowerCase()}
              </Badge>
              <span className="text-xs text-muted-foreground ml-auto">
                {question.points} pts
              </span>
              {editable && (
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0"
                    onClick={() => setEditing(true)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                    onClick={() => setShowDeleteDialog(true)}
                    disabled={deleting}
                  >
                    {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              )}
            </div>
            <p className="text-sm mb-2">{question.prompt}</p>

            {Array.isArray(question.options) && (
              <div className="space-y-1 mb-2">
                {(question.options as string[]).map((opt, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-2 text-sm text-muted-foreground"
                  >
                    <span className="text-xs font-medium w-5">
                      {String.fromCharCode(65 + i)}.
                    </span>
                    {opt}
                  </div>
                ))}
              </div>
            )}

            {question.explanation && (
              <p className="text-xs text-muted-foreground italic mt-1 mb-2">
                Explanation: {question.explanation}
              </p>
            )}

            {allTags.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {allTags.map((tag, i) => (
                  <Badge key={i} variant="secondary" className="text-xs">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>
      </CardContent>
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete question?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this question and all student responses to it. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
