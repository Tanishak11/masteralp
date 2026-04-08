"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Upload, Loader2, CheckCircle2, AlertTriangle, FileJson } from "lucide-react";
import { toast } from "sonner";

interface Props {
  courseId: string;
  assessmentId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}

const EXAMPLE_JSON = `[
  {
    "prompt": "What is the time value of money?",
    "type": "MULTIPLE_CHOICE",
    "difficulty": "MEDIUM",
    "points": 2,
    "options": ["A dollar today is worth more than a dollar tomorrow", "Money grows on trees", "Interest rates don't matter", "Cash is king"],
    "answerKey": { "correctIndex": 0 },
    "topicNames": ["Finance Basics"],
    "conceptNames": ["Time Value of Money"]
  }
]`;

export function QuestionImportDialog({
  courseId,
  assessmentId,
  open,
  onOpenChange,
  onImported,
}: Props) {
  const [jsonInput, setJsonInput] = useState("");
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{
    imported: number;
    skipped: number;
    errors: string[];
  } | null>(null);

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;

      if (file.name.endsWith(".csv")) {
        try {
          const questions = parseCsv(text);
          setJsonInput(JSON.stringify(questions, null, 2));
          toast.success(`Parsed ${questions.length} questions from CSV`);
        } catch {
          toast.error("Failed to parse CSV");
        }
      } else {
        setJsonInput(text);
      }
    };
    reader.readAsText(file);
  }

  function parseCsv(text: string) {
    const lines = text.split("\n").filter((l) => l.trim());
    if (lines.length < 2) return [];

    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const questions = [];

    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(",").map((v) => v.trim().replace(/^"|"$/g, ""));
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        row[h] = values[idx] ?? "";
      });

      if (!row.prompt) continue;

      const q: Record<string, unknown> = {
        prompt: row.prompt,
        type: row.type || "MULTIPLE_CHOICE",
        difficulty: row.difficulty || "MEDIUM",
        points: Number(row.points) || 1,
      };

      if (row.explanation) q.explanation = row.explanation;
      if (row.options) q.options = row.options.split("|").map((o) => o.trim());
      if (row.answer_index) q.answerKey = { correctIndex: Number(row.answer_index) };
      if (row.topics) q.topicNames = row.topics.split("|").map((t) => t.trim());
      if (row.concepts) q.conceptNames = row.concepts.split("|").map((c) => c.trim());

      questions.push(q);
    }

    return questions;
  }

  async function handleImport() {
    setImporting(true);
    setResult(null);

    let questions;
    try {
      questions = JSON.parse(jsonInput);
      if (!Array.isArray(questions)) {
        toast.error("Input must be a JSON array");
        setImporting(false);
        return;
      }
    } catch {
      toast.error("Invalid JSON");
      setImporting(false);
      return;
    }

    try {
      const res = await fetch(
        `/api/courses/${courseId}/assessments/${assessmentId}/questions/import`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questions }),
        }
      );

      if (!res.ok) {
        const err = await res.json();
        toast.error(err.error || "Import failed");
        setImporting(false);
        return;
      }

      const data = await res.json();
      setResult(data);

      if (data.imported > 0) {
        toast.success(`${data.imported} questions imported`);
        onImported();
      }
    } catch {
      toast.error("Import failed");
    } finally {
      setImporting(false);
    }
  }

  function handleClose(open: boolean) {
    if (!open) {
      setJsonInput("");
      setResult(null);
    }
    onOpenChange(open);
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileJson className="h-4 w-4" />
            Import questions
          </DialogTitle>
          <DialogDescription>
            Paste JSON or upload a JSON/CSV file. Topic and concept names are matched automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex gap-2">
            <label className="cursor-pointer">
              <input
                type="file"
                accept=".json,.csv"
                className="hidden"
                onChange={handleFileUpload}
              />
              <Button variant="outline" size="sm" asChild>
                <span>
                  <Upload className="mr-2 h-3.5 w-3.5" />
                  Upload file
                </span>
              </Button>
            </label>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setJsonInput(EXAMPLE_JSON)}
            >
              Load example
            </Button>
          </div>

          <div className="space-y-2">
            <Label>Questions (JSON array)</Label>
            <Textarea
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='[{ "prompt": "...", "type": "MULTIPLE_CHOICE", ... }]'
              rows={12}
              className="font-mono text-xs"
            />
          </div>

          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer font-medium">JSON format reference</summary>
            <div className="mt-2 rounded-lg bg-muted/30 p-3 space-y-1">
              <p><strong>prompt</strong> (required): Question text</p>
              <p><strong>type</strong>: MULTIPLE_CHOICE, TRUE_FALSE, SHORT_ANSWER, LONG_ANSWER, MULTIPLE_SELECT</p>
              <p><strong>difficulty</strong>: EASY, MEDIUM, HARD</p>
              <p><strong>points</strong>: Number (default 1)</p>
              <p><strong>options</strong>: Array of strings (for MC/MS)</p>
              <p><strong>answerKey</strong>: {`{ "correctIndex": 0 }`} for MC, {`{ "correctIndices": [0, 2] }`} for MS</p>
              <p><strong>explanation</strong>: Explanation shown after grading</p>
              <p><strong>topicNames</strong>: Array of topic names to link</p>
              <p><strong>conceptNames</strong>: Array of concept names to link</p>
            </div>
          </details>

          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer font-medium">CSV format reference</summary>
            <div className="mt-2 rounded-lg bg-muted/30 p-3">
              <p>Columns: prompt, type, difficulty, points, options (pipe-separated), answer_index, explanation, topics (pipe-separated), concepts (pipe-separated)</p>
            </div>
          </details>

          {result && (
            <div className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center gap-4">
                <Badge variant="default" className="gap-1">
                  <CheckCircle2 className="h-3 w-3" />
                  {result.imported} imported
                </Badge>
                {result.skipped > 0 && (
                  <Badge variant="secondary" className="gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    {result.skipped} skipped
                  </Badge>
                )}
              </div>
              {result.errors.length > 0 && (
                <div className="text-xs text-destructive space-y-0.5">
                  {result.errors.slice(0, 5).map((err, i) => (
                    <p key={i}>{err}</p>
                  ))}
                  {result.errors.length > 5 && (
                    <p>...and {result.errors.length - 5} more</p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => handleClose(false)}>
              Cancel
            </Button>
            <Button onClick={handleImport} disabled={importing || !jsonInput.trim()}>
              {importing && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}
              Import questions
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
