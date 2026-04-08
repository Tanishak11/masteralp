"use client";

import { useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MaterialSelector } from "@/components/features/materials/material-selector";
import { SourceAttribution } from "@/components/features/materials/source-attribution";
import {
  ArrowLeft,
  BookMarked,
  ClipboardList,
  Sparkles,
  Loader2,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";

type GenerationType = "study_plan" | "quiz" | "practice_test" | "chapter_test" | "mixed_review";

interface GeneratedStudyPlan {
  title: string;
  overview: string;
  estimatedHours: number;
  coverageLevel: string;
  confidenceLevel: string;
  completenessNotes: string;
  topics: {
    name: string;
    description: string;
    estimatedMinutes: number;
    difficulty: string;
    keyPoints: string[];
    sourceMaterials: string[];
    reviewCadence: string;
  }[];
  warnings: string[];
  sourceAttribution: string[];
}

interface GeneratedQuiz {
  title: string;
  questions: {
    type: string;
    prompt: string;
    options?: string[];
    correctAnswer: string;
    correctIndex?: number;
    explanation: string;
    difficulty: string;
    topic: string;
    sourceReference: string;
  }[];
  coverageLevel: string;
  confidenceLevel: string;
  warnings: string[];
  sourceAttribution: string[];
}

export default function GenerateFromMaterialsPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const preselectedId = searchParams.get("materialId");
  const courseId = searchParams.get("courseId");

  const [step, setStep] = useState<"select" | "configure" | "generating" | "result">("select");
  const [selectedMaterialIds, setSelectedMaterialIds] = useState<string[]>(
    preselectedId ? [preselectedId] : []
  );
  const [generationType, setGenerationType] = useState<GenerationType>("study_plan");

  // Quiz config
  const [questionCount, setQuestionCount] = useState(10);
  const [difficulty, setDifficulty] = useState("MIXED");
  const [questionTypes, setQuestionTypes] = useState(["MULTIPLE_CHOICE"]);
  const [focusTopics, setFocusTopics] = useState("");

  // Results
  const [studyPlan, setStudyPlan] = useState<GeneratedStudyPlan | null>(null);
  const [quiz, setQuiz] = useState<GeneratedQuiz | null>(null);
  const [resultMeta, setResultMeta] = useState<{
    id: string;
    sourceCount: number;
    chunkCount: number;
    materialSources?: { title: string; role: "professor" | "student" }[];
  } | null>(null);

  const isQuizType = generationType !== "study_plan";

  const handleGenerate = async () => {
    if (selectedMaterialIds.length === 0) {
      toast.error("Select at least one material");
      return;
    }

    setStep("generating");

    try {
      if (generationType === "study_plan") {
        const res = await fetch("/api/materials/generate/study-plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            materialIds: selectedMaterialIds,
            preferences: {
              focusTopics: focusTopics ? focusTopics.split(",").map((t) => t.trim()) : undefined,
            },
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setStudyPlan(data.plan);
        setResultMeta({ id: data.id, sourceCount: data.sourceCount, chunkCount: data.chunkCount, materialSources: data.materialSources });
      } else {
        const res = await fetch("/api/materials/generate/quiz", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            materialIds: selectedMaterialIds,
            type: generationType,
            questionCount,
            difficulty,
            questionTypes,
            topics: focusTopics ? focusTopics.split(",").map((t) => t.trim()) : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setQuiz(data.quiz);
        setResultMeta({ id: data.id, sourceCount: data.sourceCount, chunkCount: data.chunkCount });
      }

      setStep("result");
      toast.success("Generated successfully!");
    } catch (err) {
      setStep("configure");
      toast.error(err instanceof Error ? err.message : "Generation failed");
    }
  };

  return (
    <>
      <div className="mb-4">
        <Link
          href="/student/materials"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Materials
        </Link>
      </div>

      <PageHeader
        title="Generate from Materials"
        description="Create study plans, quizzes, and tests grounded in your uploaded materials."
      />

      {/* Progress indicator */}
      <div className="mb-8 flex items-center gap-2">
        {[
          { key: "select", label: "Select Materials" },
          { key: "configure", label: "Configure" },
          { key: "result", label: "Result" },
        ].map((s, i) => (
          <div key={s.key} className="flex items-center gap-2">
            {i > 0 && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
            <div
              className={`flex items-center gap-1.5 text-sm font-medium ${
                step === s.key || (step === "generating" && s.key === "result")
                  ? "text-primary"
                  : step === "result" || (step === "generating" && i < 2) || (step === "configure" && i === 0)
                    ? "text-foreground"
                    : "text-muted-foreground"
              }`}
            >
              {(step === "result" && s.key !== "result") ||
              (step === "configure" && s.key === "select") ||
              (step === "generating" && i < 2) ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : null}
              {s.label}
            </div>
          </div>
        ))}
      </div>

      {/* Step 1: Select Materials */}
      {step === "select" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Choose your source materials</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <MaterialSelector
              selectedIds={selectedMaterialIds}
              onSelectionChange={setSelectedMaterialIds}
              courseId={courseId ?? undefined}
              includeProfessorMaterials
            />
            <div className="flex justify-end">
              <Button
                onClick={() => setStep("configure")}
                disabled={selectedMaterialIds.length === 0}
              >
                Continue
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Configure */}
      {step === "configure" && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">What would you like to generate?</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  { key: "study_plan", label: "Study Plan", icon: BookMarked, desc: "Organized learning path with topics, time estimates, and review cadence" },
                  { key: "quiz", label: "Quiz", icon: ClipboardList, desc: "Quick-check questions to test your understanding" },
                  { key: "practice_test", label: "Practice Test", icon: ClipboardList, desc: "Full-length practice assessment" },
                  { key: "chapter_test", label: "Chapter Test", icon: ClipboardList, desc: "Test focused on specific chapters" },
                  { key: "mixed_review", label: "Mixed Review", icon: ClipboardList, desc: "Mixed question types across all topics" },
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setGenerationType(opt.key as GenerationType)}
                    className={`flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-all ${
                      generationType === opt.key
                        ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                        : "border-border hover:border-border/80 hover:bg-muted/30"
                    }`}
                  >
                    <opt.icon className="h-5 w-5 text-primary" />
                    <div>
                      <p className="text-sm font-medium">{opt.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{opt.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          {isQuizType && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Quiz Settings</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Number of questions</Label>
                    <Input
                      type="number"
                      min={1}
                      max={30}
                      value={questionCount}
                      onChange={(e) => setQuestionCount(parseInt(e.target.value) || 10)}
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
                        <SelectItem value="MIXED">Mixed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Question types</Label>
                  <div className="flex flex-wrap gap-2">
                    {["MULTIPLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER"].map((t) => (
                      <Badge
                        key={t}
                        variant={questionTypes.includes(t) ? "default" : "outline"}
                        className="cursor-pointer"
                        onClick={() => {
                          if (questionTypes.includes(t)) {
                            if (questionTypes.length > 1) {
                              setQuestionTypes(questionTypes.filter((x) => x !== t));
                            }
                          } else {
                            setQuestionTypes([...questionTypes, t]);
                          }
                        }}
                      >
                        {t.replace(/_/g, " ").toLowerCase()}
                      </Badge>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Optional: Focus topics</CardTitle>
            </CardHeader>
            <CardContent>
              <Input
                placeholder="e.g., photosynthesis, cell division, genetics"
                value={focusTopics}
                onChange={(e) => setFocusTopics(e.target.value)}
              />
              <p className="text-xs text-muted-foreground mt-2">
                Leave blank to cover all topics in the selected materials.
              </p>
            </CardContent>
          </Card>

          <div className="flex items-center justify-between">
            <Button variant="outline" onClick={() => setStep("select")}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
            <Button onClick={handleGenerate}>
              <Sparkles className="mr-2 h-4 w-4" />
              Generate
            </Button>
          </div>
        </div>
      )}

      {/* Generating state */}
      {step === "generating" && (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-primary mb-4" />
            <h3 className="text-lg font-medium">Generating from your materials...</h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-md text-center">
              Atlas is analyzing {selectedMaterialIds.length} material{selectedMaterialIds.length !== 1 ? "s" : ""},{" "}
              extracting key concepts, and building your{" "}
              {generationType === "study_plan" ? "study plan" : "assessment"}.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Results */}
      {step === "result" && (
        <div className="space-y-6">
          {/* Attribution */}
          <SourceAttribution
            sourceCount={resultMeta?.sourceCount ?? 0}
            sourceNames={studyPlan?.sourceAttribution ?? quiz?.sourceAttribution ?? []}
            sources={resultMeta?.materialSources?.map((s) => ({ name: s.title, role: s.role }))}
            coverageLevel={studyPlan?.coverageLevel ?? quiz?.coverageLevel}
            confidenceLevel={studyPlan?.confidenceLevel ?? quiz?.confidenceLevel}
            completenessNotes={studyPlan?.completenessNotes}
            warnings={studyPlan?.warnings ?? quiz?.warnings}
          />

          {/* Study Plan Result */}
          {studyPlan && (
            <div className="space-y-4">
              <Card className="border-primary/20 bg-primary/[0.02]">
                <CardHeader>
                  <CardTitle>{studyPlan.title}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm">{studyPlan.overview}</p>
                  <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                    <span>~{studyPlan.estimatedHours} hours total</span>
                    <span>{studyPlan.topics.length} topics</span>
                  </div>
                </CardContent>
              </Card>

              {studyPlan.topics.map((topic, i) => (
                <Card key={i}>
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                          {i + 1}
                        </span>
                        <h3 className="text-sm font-medium">{topic.name}</h3>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[10px]">
                          {topic.difficulty}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          ~{topic.estimatedMinutes} min
                        </span>
                      </div>
                    </div>
                    <p className="text-sm text-muted-foreground mb-3">{topic.description}</p>
                    {topic.keyPoints.length > 0 && (
                      <div className="mb-2">
                        <p className="text-xs font-medium text-muted-foreground mb-1">Key points</p>
                        <ul className="space-y-1">
                          {topic.keyPoints.map((kp, j) => (
                            <li key={j} className="text-xs text-muted-foreground flex items-start gap-1.5">
                              <span className="mt-1.5 h-1 w-1 rounded-full bg-muted-foreground shrink-0" />
                              {kp}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                      <span>Review: {topic.reviewCadence}</span>
                      {topic.sourceMaterials.map((s) => (
                        <Badge key={s} variant="secondary" className="text-[10px]">
                          {s}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* Quiz Result */}
          {quiz && (
            <div className="space-y-4">
              <Card className="border-primary/20 bg-primary/[0.02]">
                <CardHeader>
                  <CardTitle>{quiz.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground">
                    {quiz.questions.length} questions generated from your materials.
                  </p>
                </CardContent>
              </Card>

              {quiz.questions.map((q, i) => (
                <Card key={i}>
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-start gap-3">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary shrink-0">
                        {i + 1}
                      </span>
                      <div className="flex-1 min-w-0 space-y-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant="outline" className="text-[10px]">
                            {q.type.replace(/_/g, " ")}
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            {q.difficulty}
                          </Badge>
                          <span className="text-[10px] text-muted-foreground">
                            {q.topic}
                          </span>
                        </div>

                        <p className="text-sm font-medium">{q.prompt}</p>

                        {q.options && (
                          <div className="space-y-1.5">
                            {q.options.map((opt, oi) => (
                              <div
                                key={oi}
                                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                                  oi === q.correctIndex
                                    ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/40 dark:bg-emerald-950/20"
                                    : ""
                                }`}
                              >
                                <span className="text-xs text-muted-foreground font-medium w-4">
                                  {String.fromCharCode(65 + oi)}.
                                </span>
                                {opt}
                                {oi === q.correctIndex && (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 ml-auto shrink-0" />
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {q.type === "TRUE_FALSE" && (
                          <p className="text-sm">
                            Answer: <span className="font-medium">{q.correctAnswer}</span>
                          </p>
                        )}

                        {q.type === "SHORT_ANSWER" && (
                          <div className="rounded-lg bg-muted/30 p-3">
                            <p className="text-xs font-medium text-muted-foreground mb-1">Expected answer</p>
                            <p className="text-sm">{q.correctAnswer}</p>
                          </div>
                        )}

                        <div className="rounded-lg bg-blue-50/50 dark:bg-blue-950/20 p-3">
                          <p className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-1">Explanation</p>
                          <p className="text-sm text-blue-800 dark:text-blue-300">{q.explanation}</p>
                          <p className="text-[10px] text-muted-foreground mt-1.5">
                            Source: {q.sourceReference}
                          </p>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          <div className="flex items-center gap-3">
            <Button variant="outline" onClick={() => {
              setStep("configure");
              setStudyPlan(null);
              setQuiz(null);
              setResultMeta(null);
            }}>
              Generate another
            </Button>
            <Button variant="outline" onClick={() => router.push("/student/materials")}>
              Back to Materials
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
