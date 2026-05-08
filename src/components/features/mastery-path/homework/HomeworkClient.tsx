"use client";

import { useCallback, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CameraAttachment } from "@/components/features/mastery-path/shared/CameraAttachment";
import {
  VisionDiagnosisCard,
  type VisionDiagnosis,
} from "@/components/features/mastery-path/shared/VisionDiagnosisCard";

type Concept = { id: string; name: string };

type Problem = {
  id: string;
  taskDescription: string;
  conceptHintId: string | null;
  diagnosis?: {
    workAnalysisId: string;
    diagnosis: VisionDiagnosis;
    imageUrl: string;
  };
};

interface Props {
  courseId: string;
  concepts: Concept[];
}

export function HomeworkClient({ courseId, concepts }: Props) {
  const [problems, setProblems] = useState<Problem[]>([
    { id: crypto.randomUUID(), taskDescription: "", conceptHintId: null },
  ]);

  const addProblem = useCallback(() => {
    setProblems((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        taskDescription: "",
        conceptHintId: null,
      },
    ]);
  }, []);

  const removeProblem = useCallback((id: string) => {
    setProblems((prev) => (prev.length > 1 ? prev.filter((p) => p.id !== id) : prev));
  }, []);

  const updateProblem = useCallback(
    (id: string, patch: Partial<Problem>) => {
      setProblems((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      );
    },
    [],
  );

  const totalDiagnosed = problems.filter((p) => p.diagnosis).length;
  const concerns = problems
    .flatMap((p) =>
      p.diagnosis?.diagnosis.lineByLineDiagnosis
        .filter(
          (l) =>
            l.verdict === "conceptual_error" || l.verdict === "missing_step",
        )
        .map((l) => ({ problemId: p.id, line: l }))
        ?? [],
    )
    .slice(0, 8);

  return (
    <div className="space-y-6">
      <Card className="space-y-2 p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium">
              Photograph each problem you tried.
            </p>
            <p className="text-xs text-muted-foreground">
              Atlas reads it line by line, attributes each to a course concept,
              and routes weak spots back into your study plan.
            </p>
          </div>
          <Button size="sm" onClick={addProblem}>
            <Plus className="mr-1 h-3 w-3" />
            Add problem
          </Button>
        </div>
        {totalDiagnosed > 0 && (
          <p className="text-xs text-muted-foreground">
            {totalDiagnosed}/{problems.length} problems diagnosed.
            {concerns.length > 0 && (
              <span className="ml-1 text-amber-700 dark:text-amber-300">
                {concerns.length} weak-spot lines flagged.
              </span>
            )}
          </p>
        )}
      </Card>

      <div className="space-y-4">
        {problems.map((problem, idx) => (
          <Card key={problem.id} className="space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 text-xs uppercase tracking-wide text-muted-foreground">
                Problem {idx + 1}
              </div>
              {problems.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => removeProblem(problem.id)}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              )}
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  What is this problem asking?
                </span>
                <textarea
                  value={problem.taskDescription}
                  onChange={(e) =>
                    updateProblem(problem.id, {
                      taskDescription: e.target.value,
                    })
                  }
                  placeholder="e.g. Find dy/dx for y = x² · sin(x)"
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                  rows={2}
                  maxLength={600}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Concept (optional hint)
                </span>
                <select
                  value={problem.conceptHintId ?? ""}
                  onChange={(e) =>
                    updateProblem(problem.id, {
                      conceptHintId: e.target.value || null,
                    })
                  }
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">No hint</option>
                  {concepts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {problem.taskDescription.trim().length >= 3 ? (
              problem.diagnosis ? (
                <VisionDiagnosisCard
                  diagnosis={problem.diagnosis.diagnosis}
                  imageUrl={problem.diagnosis.imageUrl}
                />
              ) : (
                <CameraAttachment
                  courseId={courseId}
                  taskDescription={problem.taskDescription}
                  conceptHintId={problem.conceptHintId}
                  defaultMode="diagnose"
                  hideInlineCard
                  onDiagnosis={(d) =>
                    updateProblem(problem.id, { diagnosis: d })
                  }
                />
              )
            ) : (
              <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                Describe the problem first, then photograph your work.
              </p>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
