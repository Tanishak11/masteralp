"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";

interface TaxonomyItem {
  id: string;
  name?: string;
  code?: string;
  description?: string;
}

interface Props {
  courseId: string;
  assessmentId: string;
  onSaved: () => void;
  onCancel: () => void;
}

export function QuestionEditor({
  courseId,
  assessmentId,
  onSaved,
  onCancel,
}: Props) {
  const [type, setType] = useState("MULTIPLE_CHOICE");
  const [prompt, setPrompt] = useState("");
  const [points, setPoints] = useState(1);
  const [difficulty, setDifficulty] = useState("MEDIUM");
  const [explanation, setExplanation] = useState("");
  const [options, setOptions] = useState<string[]>(["", "", "", ""]);
  const [correctAnswer, setCorrectAnswer] = useState<number | string>(0);
  const [baselineAnswer, setBaselineAnswer] = useState("");
  const [rubric, setRubric] = useState("");
  const [saving, setSaving] = useState(false);

  const [taxonomy, setTaxonomy] = useState<{
    topics: TaxonomyItem[];
    concepts: TaxonomyItem[];
    chapters: TaxonomyItem[];
    objectives: TaxonomyItem[];
  }>({ topics: [], concepts: [], chapters: [], objectives: [] });

  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [selectedConcepts, setSelectedConcepts] = useState<string[]>([]);
  const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
  const [selectedObjectives, setSelectedObjectives] = useState<string[]>([]);

  useEffect(() => {
    fetch(`/api/courses/${courseId}/taxonomy`)
      .then((r) => r.json())
      .then(setTaxonomy);
  }, [courseId]);

  const needsOptions =
    type === "MULTIPLE_CHOICE" ||
    type === "MULTIPLE_SELECT" ||
    type === "TRUE_FALSE";
  const needsBaseline = type === "SHORT_ANSWER" || type === "LONG_ANSWER";

  async function handleSave() {
    if (!prompt.trim()) {
      toast.error("Question prompt is required");
      return;
    }
    setSaving(true);

    let answerKey: unknown;
    if (type === "MULTIPLE_CHOICE") {
      answerKey = { correctIndex: Number(correctAnswer) };
    } else if (type === "MULTIPLE_SELECT") {
      answerKey = {
        correctIndices:
          typeof correctAnswer === "string"
            ? correctAnswer.split(",").map(Number)
            : [Number(correctAnswer)],
      };
    } else if (type === "TRUE_FALSE") {
      answerKey = { correct: correctAnswer === 0 || correctAnswer === "true" };
    } else if (type === "SHORT_ANSWER") {
      answerKey = { acceptedAnswers: [baselineAnswer] };
    }

    const res = await fetch(
      `/api/courses/${courseId}/assessments/${assessmentId}/questions`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          prompt,
          points,
          difficulty,
          explanation: explanation || undefined,
          answerKey,
          options: needsOptions
            ? type === "TRUE_FALSE"
              ? ["True", "False"]
              : options.filter((o) => o.trim())
            : undefined,
          baselineAnswer: needsBaseline ? baselineAnswer : undefined,
          rubric: rubric || undefined,
          topicIds: selectedTopics,
          conceptIds: selectedConcepts,
          chapterIds: selectedChapters,
          objectiveIds: selectedObjectives,
        }),
      }
    );

    if (res.ok) {
      toast.success("Question added");
      onSaved();
    } else {
      toast.error("Failed to add question");
    }
    setSaving(false);
  }

  function toggleTag(
    id: string,
    selected: string[],
    setter: (v: string[]) => void
  ) {
    setter(
      selected.includes(id)
        ? selected.filter((s) => s !== id)
        : [...selected, id]
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label>Type</Label>
          <Select value={type} onValueChange={(v) => v && setType(v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="MULTIPLE_CHOICE">Multiple Choice</SelectItem>
              <SelectItem value="MULTIPLE_SELECT">Multiple Select</SelectItem>
              <SelectItem value="TRUE_FALSE">True / False</SelectItem>
              <SelectItem value="SHORT_ANSWER">Short Answer</SelectItem>
              <SelectItem value="LONG_ANSWER">Long Answer</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Points</Label>
          <Input
            type="number"
            value={points}
            onChange={(e) => setPoints(Number(e.target.value))}
            min={0.5}
            step={0.5}
          />
        </div>
        <div className="space-y-2">
          <Label>Difficulty</Label>
          <Select value={difficulty} onValueChange={(v) => v && setDifficulty(v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="EASY">Easy</SelectItem>
              <SelectItem value="MEDIUM">Medium</SelectItem>
              <SelectItem value="HARD">Hard</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <Label>Question Prompt</Label>
        <Textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Enter the question..."
          rows={3}
        />
      </div>

      {needsOptions && type !== "TRUE_FALSE" && (
        <div className="space-y-3">
          <Label>Answer Options</Label>
          {options.map((opt, i) => (
            <div key={i} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCorrectAnswer(i)}
                className={`h-6 w-6 rounded-full border-2 flex items-center justify-center text-xs shrink-0 transition-colors ${
                  Number(correctAnswer) === i
                    ? "border-green-500 bg-green-500 text-white"
                    : "border-border hover:border-zinc-400"
                }`}
              >
                {String.fromCharCode(65 + i)}
              </button>
              <Input
                value={opt}
                onChange={(e) => {
                  const newOpts = [...options];
                  newOpts[i] = e.target.value;
                  setOptions(newOpts);
                }}
                placeholder={`Option ${String.fromCharCode(65 + i)}`}
                className="h-9"
              />
              {options.length > 2 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setOptions(options.filter((_, idx) => idx !== i))
                  }
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          ))}
          {options.length < 6 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setOptions([...options, ""])}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Add option
            </Button>
          )}
        </div>
      )}

      {type === "TRUE_FALSE" && (
        <div className="space-y-2">
          <Label>Correct Answer</Label>
          <Select
            value={String(correctAnswer)}
            onValueChange={(v) => v && setCorrectAnswer(v)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">True</SelectItem>
              <SelectItem value="false">False</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {needsBaseline && (
        <>
          <div className="space-y-2">
            <Label>Baseline / Expected Answer</Label>
            <Textarea
              value={baselineAnswer}
              onChange={(e) => setBaselineAnswer(e.target.value)}
              placeholder="The ideal answer students should provide..."
              rows={3}
            />
          </div>
          <div className="space-y-2">
            <Label>Rubric (optional)</Label>
            <Textarea
              value={rubric}
              onChange={(e) => setRubric(e.target.value)}
              placeholder="Scoring rubric for AI and manual grading..."
              rows={2}
            />
          </div>
        </>
      )}

      <div className="space-y-2">
        <Label>Explanation (shown after grading)</Label>
        <Textarea
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          placeholder="Why is this the correct answer..."
          rows={2}
        />
      </div>

      <div className="space-y-3">
        <Label className="text-sm font-medium">Tags</Label>

        {taxonomy.topics.length > 0 && (
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">Topics</p>
            <div className="flex flex-wrap gap-1.5">
              {taxonomy.topics.map((t) => (
                <Badge
                  key={t.id}
                  variant={
                    selectedTopics.includes(t.id) ? "default" : "outline"
                  }
                  className="cursor-pointer"
                  onClick={() =>
                    toggleTag(t.id, selectedTopics, setSelectedTopics)
                  }
                >
                  {t.name}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {taxonomy.concepts.length > 0 && (
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">Concepts</p>
            <div className="flex flex-wrap gap-1.5">
              {taxonomy.concepts.map((c) => (
                <Badge
                  key={c.id}
                  variant={
                    selectedConcepts.includes(c.id) ? "default" : "outline"
                  }
                  className="cursor-pointer"
                  onClick={() =>
                    toggleTag(c.id, selectedConcepts, setSelectedConcepts)
                  }
                >
                  {c.name}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {taxonomy.chapters.length > 0 && (
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">Chapters</p>
            <div className="flex flex-wrap gap-1.5">
              {taxonomy.chapters.map((ch) => (
                <Badge
                  key={ch.id}
                  variant={
                    selectedChapters.includes(ch.id) ? "default" : "outline"
                  }
                  className="cursor-pointer"
                  onClick={() =>
                    toggleTag(ch.id, selectedChapters, setSelectedChapters)
                  }
                >
                  {ch.name}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {taxonomy.objectives.length > 0 && (
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">
              Learning Objectives
            </p>
            <div className="flex flex-wrap gap-1.5">
              {taxonomy.objectives.map((o) => (
                <Badge
                  key={o.id}
                  variant={
                    selectedObjectives.includes(o.id) ? "default" : "outline"
                  }
                  className="cursor-pointer"
                  onClick={() =>
                    toggleTag(
                      o.id,
                      selectedObjectives,
                      setSelectedObjectives
                    )
                  }
                >
                  {o.code || o.description}
                </Badge>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 pt-2">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : null}
          Save Question
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
