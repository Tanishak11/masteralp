"use client";

import { useState, useCallback, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Loader2,
  ChevronRight,
  ChevronLeft,
  Check,
  ClipboardList,
  BookOpen,
  Timer,
  Sparkles,
  PenLine,
  FileText,
  Brain,
  Shield,
  Zap,
  BarChart3,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { MaterialSelector } from "@/components/features/materials/material-selector";

// ── Constants ──

const ASSESSMENT_TYPES = [
  {
    value: "QUIZ",
    label: "Quiz",
    description: "Short formative check — fewer questions, tight scope",
    icon: ClipboardList,
  },
  {
    value: "EXAM",
    label: "Test",
    description: "Full evaluation — broad coverage, varied difficulty",
    icon: BookOpen,
  },
  {
    value: "BENCHMARK",
    label: "Benchmark",
    description: "Diagnostic baseline — shapes the Study Plan",
    icon: BarChart3,
  },
] as const;

const CREATION_MODES = [
  {
    value: "ai",
    label: "AI Generate",
    description: "Generate from your materials with a few guiding inputs",
    icon: Sparkles,
  },
  {
    value: "manual",
    label: "Manual",
    description: "Create an empty assessment and add questions yourself",
    icon: PenLine,
  },
] as const;

const EMPHASIS_OPTIONS = [
  { value: "RECALL", label: "Recall & definitions" },
  { value: "CONCEPTUAL", label: "Conceptual understanding" },
  { value: "APPLICATION", label: "Application & problem solving" },
  { value: "ANALYSIS", label: "Analysis & synthesis" },
  { value: "DIAGNOSTIC", label: "Diagnose misconceptions" },
];

const QUESTION_TYPES = [
  { value: "MULTIPLE_CHOICE", label: "Multiple choice" },
  { value: "MULTIPLE_SELECT", label: "Multiple select" },
  { value: "TRUE_FALSE", label: "True / false" },
  { value: "SHORT_ANSWER", label: "Short answer" },
  { value: "LONG_ANSWER", label: "Long answer" },
];

const RIGOR_LEVELS = [
  { value: "LOW", label: "Light", description: "Review / formative" },
  { value: "MEDIUM", label: "Standard", description: "Typical course assessment" },
  { value: "HIGH", label: "Rigorous", description: "Challenging" },
  { value: "VERY_HIGH", label: "Very rigorous", description: "High-stakes" },
];

const DIFFICULTY_DISTRIBUTIONS = [
  { value: "MOSTLY_EASY", label: "Mostly easy", description: "70% easy, 20% medium, 10% hard" },
  { value: "BALANCED", label: "Balanced", description: "30% easy, 40% medium, 30% hard" },
  { value: "MOSTLY_HARD", label: "Mostly hard", description: "10% easy, 30% medium, 60% hard" },
  { value: "PROGRESSIVE", label: "Progressive", description: "Easy → medium → hard" },
];

// ── Steps ──

const AI_STEPS = [
  "Mode",
  "Type",
  "Materials",
  "Guidance",
  "Policy",
  "Preview plan",
  "Review",
];

const MANUAL_STEPS = ["Mode", "Type", "Details", "Options", "Review"];

// ── Streaming progress (consumed from /api/.../generate SSE) ──
//
// Mirrors GenerationProgressEvent on the server but kept inline to avoid
// importing server-only types into a "use client" boundary.

type ServerStage =
  | { stage: "retrieval"; chunkCount: number }
  | { stage: "extraction"; unitCount: number }
  // v1 batched pipeline (kept so older clients don't crash):
  | { stage: "generation:start"; numBatches?: number; totalUnits?: number; totalSlots?: number }
  | { stage: "generation:batch-complete"; batchIndex: number; numBatches: number; durationMs: number }
  // v2 plan → generate → critic pipeline:
  | { stage: "planning"; slotCount: number; warnings: number }
  | { stage: "generation:slot-complete"; order: number; total: number; durationMs: number; attempts: number; failed: boolean }
  | { stage: "critique"; passed: number; revised: number; dropped: number }
  | { stage: "validation"; accepted: number; rejected: number }
  | { stage: "complete" };

interface GenerationProgress {
  // Ordered list of stages we render as a checklist.
  stages: {
    key: string;
    label: string;
    detail?: string;
    done: boolean;
  }[];
  // 0..1 for the progress bar (approximate — based on which stages have arrived).
  fraction: number;
}

// v2 pipeline has more stages than v1; the wizard renders all of them and
// marks irrelevant ones silently complete when the server doesn't emit them.
const STAGE_TEMPLATE: { key: string; label: string }[] = [
  { key: "retrieval", label: "Reading materials" },
  { key: "extraction", label: "Identifying assessable concepts" },
  { key: "planning", label: "Planning slots" },
  { key: "generation:slot-complete", label: "Generating questions" },
  { key: "critique", label: "Reviewing quality" },
  { key: "validation", label: "Final validation" },
  { key: "complete", label: "Done" },
];

function applyStage(prev: GenerationProgress | null, ev: ServerStage): GenerationProgress {
  // Initialize the checklist on the first event.
  const stages: GenerationProgress["stages"] =
    prev?.stages ??
    STAGE_TEMPLATE.map((s) => ({
      key: s.key,
      label: s.label,
      done: false,
      detail: undefined,
    }));

  let detailUpdate: { idx: number; detail: string } | null = null;
  let doneUpdate: number | null = null;

  // Stage indices for the v2 template:
  //   0 retrieval · 1 extraction · 2 planning · 3 generation · 4 critique ·
  //   5 validation · 6 complete
  switch (ev.stage) {
    case "retrieval":
      doneUpdate = 0;
      detailUpdate = { idx: 0, detail: `${ev.chunkCount} relevant chunks` };
      break;
    case "extraction":
      doneUpdate = 1;
      detailUpdate = { idx: 1, detail: `${ev.unitCount} units extracted` };
      break;
    case "planning":
      doneUpdate = 2;
      detailUpdate = {
        idx: 2,
        detail: `${ev.slotCount} slots${ev.warnings > 0 ? ` · ${ev.warnings} warnings` : ""}`,
      };
      break;
    case "generation:start": {
      // v1 "numBatches" / v2 "totalSlots" — render whichever arrives.
      const total = ev.totalSlots ?? ev.totalUnits ?? 0;
      detailUpdate = {
        idx: 3,
        detail: total > 0 ? `0/${total} questions` : "starting…",
      };
      break;
    }
    case "generation:batch-complete": {
      // v1 batched path: aggregate "n/N batches".
      const idx = 3;
      const completed = (() => {
        const m = stages[idx].detail?.match(/(\d+)\/(\d+) batches/);
        return m ? parseInt(m[1], 10) + 1 : 1;
      })();
      detailUpdate = { idx, detail: `${completed}/${ev.numBatches} batches` };
      if (completed >= ev.numBatches) doneUpdate = idx;
      break;
    }
    case "generation:slot-complete": {
      // v2 per-slot: aggregate "n/N questions".
      const idx = 3;
      const completed = (() => {
        const m = stages[idx].detail?.match(/(\d+)\/(\d+) questions/);
        return m ? parseInt(m[1], 10) + 1 : 1;
      })();
      detailUpdate = { idx, detail: `${completed}/${ev.total} questions` };
      if (completed >= ev.total) doneUpdate = idx;
      break;
    }
    case "critique":
      doneUpdate = 4;
      detailUpdate = {
        idx: 4,
        detail: `${ev.passed} passed${ev.revised > 0 ? `, ${ev.revised} revised` : ""}${ev.dropped > 0 ? `, ${ev.dropped} dropped` : ""}`,
      };
      break;
    case "validation":
      doneUpdate = 5;
      detailUpdate = {
        idx: 5,
        detail: `${ev.accepted} accepted${ev.rejected > 0 ? `, ${ev.rejected} rejected` : ""}`,
      };
      break;
    case "complete":
      doneUpdate = 6;
      break;
  }

  const next = stages.map((s, i) => ({
    ...s,
    done: doneUpdate != null && i <= doneUpdate ? true : s.done,
    detail: detailUpdate?.idx === i ? detailUpdate.detail : s.detail,
  }));
  const doneCount = next.filter((s) => s.done).length;
  return { stages: next, fraction: doneCount / next.length };
}

// Parse Server-Sent Events from a streaming Response body.
async function* readSSE(
  response: Response
): AsyncGenerator<{ event: string; data: string }> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // SSE messages are separated by blank lines (\n\n).
    let sepIndex;
    while ((sepIndex = buffer.indexOf("\n\n")) !== -1) {
      const raw = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);

      let event = "message";
      const dataLines: string[] = [];
      for (const line of raw.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }
      if (dataLines.length > 0) {
        yield { event, data: dataLines.join("\n") };
      }
    }
  }
}

// ── Component ──

export function AssessmentWizard({
  courseId,
  courseName,
}: {
  courseId: string;
  courseName: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [creating, setCreating] = useState(false);
  // Streamed progress from /api/.../generate (SSE). null = not generating.
  const [progress, setProgress] = useState<GenerationProgress | null>(null);

  // Common state
  const [mode, setMode] = useState<"ai" | "manual" | "">("");
  const [type, setType] = useState<string>("");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [timeLimit, setTimeLimit] = useState("");
  const [closesAt, setClosesAt] = useState("");

  // AI-specific state
  const [materialIds, setMaterialIds] = useState<string[]>([]);

  // Guidance
  const [importantTopics, setImportantTopics] = useState("");
  const [rigorLevel, setRigorLevel] = useState("MEDIUM");
  const [emphasisAreas, setEmphasisAreas] = useState<string[]>(["CONCEPTUAL"]);
  const [requiredTopics, setRequiredTopics] = useState("");
  const [excludedTopics, setExcludedTopics] = useState("");
  const [questionTypes, setQuestionTypes] = useState<string[]>([
    "MULTIPLE_CHOICE",
  ]);
  const [difficultyDist, setDifficultyDist] = useState("BALANCED");
  const [commonMistakes, setCommonMistakes] = useState("");
  const [questionCount, setQuestionCount] = useState("15");
  const [additionalNotes, setAdditionalNotes] = useState("");

  // Policy
  const [assessmentStyle, setAssessmentStyle] = useState("");
  const [noTrickQuestions, setNoTrickQuestions] = useState(true);
  const [avoidUntaughtContent, setAvoidUntaughtContent] = useState(true);
  const [alignToSyllabus, setAlignToSyllabus] = useState(true);
  const [emphasizeApplication, setEmphasizeApplication] = useState(false);
  const [includeCumulativeReview, setIncludeCumulativeReview] = useState(false);
  const [gradingPhilosophy, setGradingPhilosophy] = useState("");
  const [additionalRules, setAdditionalRules] = useState("");

  // Generation results
  const [generationResult, setGenerationResult] = useState<{
    questionsGenerated: number;
    coverageLevel: string;
    warnings: string[];
    generationSummary: string;
    designRationale: string;
    sourceAttribution: string[];
    topicDistribution: Record<string, number>;
    difficultyDistribution: Record<string, number>;
  } | null>(null);

  // Plan preview (v2 pipeline). Deterministic server-side — if the inputs
  // don't change between preview and generate, the preview IS what the
  // student will see (minus the question text itself).
  type PlanPreviewSlot = {
    slotId: string;
    order: number;
    type: string;
    difficulty: "EASY" | "MEDIUM" | "HARD";
    cognitiveLevel: string;
    rigorBoost: number;
    points: number;
    requiredTopic?: string;
    isImportantTopic: boolean;
    emphasisArea?: string;
    angle: string;
    isReuse: boolean;
    pinCorrectBool?: boolean;
    unit: {
      id: string;
      type: string;
      title: string;
      topic?: string;
      concept?: string;
    };
  };
  type PlanPreviewResponse = {
    slots: PlanPreviewSlot[];
    distribution: {
      byType: Record<string, number>;
      byDifficulty: Record<"EASY" | "MEDIUM" | "HARD", number>;
      byTopic: Record<string, number>;
      bloomLadder: Record<string, number>;
      requiredTopicCoverage: { topic: string; covered: boolean }[];
      excludedTopicHits: string[];
    };
    warnings: string[];
    unitShortfall: number;
    unitsFound: number;
    chunksFound: number;
    materialTitles: string[];
  };
  const [planPreview, setPlanPreview] = useState<PlanPreviewResponse | null>(
    null
  );
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planExpanded, setPlanExpanded] = useState(false);

  // Signature of inputs that affect the plan. When any of these change,
  // a previously-fetched plan is stale and should be discarded.
  const planInputKey = useMemo(
    () =>
      JSON.stringify({
        type,
        materialIds,
        importantTopics,
        rigorLevel,
        emphasisAreas,
        requiredTopics,
        excludedTopics,
        questionTypes,
        difficultyDist,
        commonMistakes,
        questionCount,
        additionalNotes,
        assessmentStyle,
        noTrickQuestions,
        avoidUntaughtContent,
        alignToSyllabus,
        emphasizeApplication,
        includeCumulativeReview,
        gradingPhilosophy,
        additionalRules,
      }),
    [
      type,
      materialIds,
      importantTopics,
      rigorLevel,
      emphasisAreas,
      requiredTopics,
      excludedTopics,
      questionTypes,
      difficultyDist,
      commonMistakes,
      questionCount,
      additionalNotes,
      assessmentStyle,
      noTrickQuestions,
      avoidUntaughtContent,
      alignToSyllabus,
      emphasizeApplication,
      includeCumulativeReview,
      gradingPhilosophy,
      additionalRules,
    ]
  );
  const [planKeyAtFetch, setPlanKeyAtFetch] = useState<string | null>(null);
  const planStale = planPreview !== null && planKeyAtFetch !== planInputKey;

  const steps = mode === "ai" ? AI_STEPS : MANUAL_STEPS;

  const canProceed = useCallback(() => {
    if (step === 0) return mode !== "";
    if (mode === "ai") {
      if (step === 1) return type !== "";
      if (step === 2) return materialIds.length > 0;
      if (step === 3) return questionTypes.length > 0 && parseInt(questionCount) > 0;
      if (step === 4) return true; // Policy
      if (step === 5)
        return planPreview !== null && !planLoading && !planStale && !planError;
      return true;
    } else {
      if (step === 1) return type !== "";
      if (step === 2) return title.trim().length > 0;
      return true;
    }
  }, [step, mode, type, materialIds, questionTypes, questionCount, title, planPreview, planLoading, planStale, planError]);

  // ── Plan preview fetch ──
  //
  // Runs when the user lands on step 5 (Preview plan) OR when they edit any
  // upstream field while on step 5 (discarding the stale plan). Uses the
  // /plan-preview endpoint which runs the deterministic front-half of the
  // v2 pipeline (retrieval + unit extraction + planner) and returns the
  // exact slot plan that /generate will later produce.
  const onPreviewStep = mode === "ai" && step === 5;
  useEffect(() => {
    if (!onPreviewStep) return;
    if (planLoading) return;
    if (planPreview && !planStale) return;

    let cancelled = false;
    setPlanLoading(true);
    setPlanError(null);
    setPlanKeyAtFetch(planInputKey);

    fetch(`/api/courses/${courseId}/assessments/plan-preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type,
        materialIds,
        guidance: {
          importantTopics,
          rigorLevel,
          emphasisAreas,
          requiredTopics,
          excludedTopics,
          questionTypes,
          difficultyDistribution: difficultyDist,
          commonMistakes,
          questionCount: parseInt(questionCount) || 15,
          additionalNotes,
        },
        policyRules: {
          assessmentStyle,
          noTrickQuestions,
          avoidUntaughtContent,
          alignToSyllabus,
          emphasizeApplication,
          includeCumulativeReview,
          difficultyConstraints: "",
          questionTypeConstraints: "",
          gradingPhilosophy,
          additionalRules,
        },
      }),
    })
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) {
          let msg = "Failed to build plan preview";
          try {
            const j = await res.json();
            msg = j.error || msg;
          } catch {}
          throw new Error(msg);
        }
        const data = (await res.json()) as PlanPreviewResponse;
        if (cancelled) return;
        setPlanPreview(data);
      })
      .catch((err) => {
        if (cancelled) return;
        setPlanError(err instanceof Error ? err.message : "Plan preview failed");
        setPlanPreview(null);
      })
      .finally(() => {
        if (!cancelled) setPlanLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // planInputKey captures all the generate-affecting fields; the other
    // deps are static refs we use inside the fetch body.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onPreviewStep, planInputKey]);

  function toggleArrayItem(arr: string[], item: string, setter: (v: string[]) => void) {
    setter(arr.includes(item) ? arr.filter((i) => i !== item) : [...arr, item]);
  }

  // ── Manual create ──

  async function handleManualCreate() {
    setCreating(true);
    try {
      const body: Record<string, unknown> = { title: title.trim(), type };
      if (instructions.trim()) body.instructions = instructions.trim();
      if (timeLimit) body.timeLimit = parseInt(timeLimit, 10);

      const res = await fetch(`/api/courses/${courseId}/assessments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) throw new Error("Failed to create assessment");
      const { assessment } = await res.json();

      if (closesAt) {
        await fetch(`/api/courses/${courseId}/assessments/${assessment.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ closesAt: new Date(closesAt).toISOString() }),
        });
      }

      toast.success("Assessment created!");
      router.push(
        `/professor/courses/${courseId}/assessments/${assessment.id}`
      );
    } catch {
      toast.error("Failed to create assessment");
      setCreating(false);
    }
  }

  // ── AI generate ──

  async function handleAIGenerate() {
    setCreating(true);
    setProgress(null);
    try {
      const typeLabel = type === "EXAM" ? "Test" : type === "BENCHMARK" ? "Benchmark" : "Quiz";
      const autoTitle = title.trim() || `${courseName.split("—")[0].trim()} ${typeLabel}`;

      const res = await fetch(`/api/courses/${courseId}/assessments/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: autoTitle,
          type,
          materialIds,
          instructions: instructions.trim() || undefined,
          timeLimit: timeLimit ? parseInt(timeLimit, 10) : undefined,
          guidance: {
            importantTopics,
            rigorLevel,
            emphasisAreas,
            requiredTopics,
            excludedTopics,
            questionTypes,
            difficultyDistribution: difficultyDist,
            commonMistakes,
            questionCount: parseInt(questionCount) || 15,
            additionalNotes,
          },
          policyRules: {
            assessmentStyle,
            noTrickQuestions,
            avoidUntaughtContent,
            alignToSyllabus,
            emphasizeApplication,
            includeCumulativeReview,
            difficultyConstraints: "",
            questionTypeConstraints: "",
            gradingPhilosophy,
            additionalRules,
          },
        }),
      });

      if (!res.ok) {
        // Server emitted a JSON error before opening the stream (auth/validation).
        let message = "Generation failed";
        try {
          const data = await res.json();
          message = data.message || data.error || message;
        } catch {
          // body wasn't JSON; keep generic message
        }
        throw new Error(message);
      }

      // SSE stream — consume events and update progress as they arrive.
      // Generation payload mirrors the route's `complete` event shape.
      type CompletePayload = {
        assessment: { id: string };
        generation: {
          questionsGenerated: number;
          coverageLevel: string;
          warnings: string[];
          generationSummary: string;
          designRationale: string;
          sourceAttribution: string[];
          topicDistribution: Record<string, number>;
          difficultyDistribution: Record<string, number>;
        };
      };
      let completePayload: CompletePayload | null = null;
      let errorMessage: string | null = null;

      for await (const { event, data } of readSSE(res)) {
        if (event === "stage") {
          const ev = JSON.parse(data) as ServerStage;
          setProgress((prev) => applyStage(prev, ev));
        } else if (event === "complete") {
          completePayload = JSON.parse(data);
        } else if (event === "error") {
          const parsed = JSON.parse(data) as { message?: string };
          errorMessage = parsed.message ?? "Generation failed";
        }
      }

      if (errorMessage) throw new Error(errorMessage);
      if (!completePayload) throw new Error("Stream ended without a result");

      setGenerationResult(completePayload.generation);
      toast.success(
        `Generated ${completePayload.generation.questionsGenerated} questions!`
      );
      router.push(
        `/professor/courses/${courseId}/assessments/${completePayload.assessment.id}`
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to generate assessment"
      );
      setCreating(false);
      setProgress(null);
    }
  }

  // ── Render ──

  return (
    <div className="max-w-2xl mx-auto">
      {/* Step indicator */}
      <div className="flex items-center gap-2 mb-8">
        {steps.map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            {i > 0 && <div className="h-px w-8 bg-border" />}
            <div
              className={cn(
                "flex items-center gap-2 text-sm",
                i <= step
                  ? "text-foreground font-medium"
                  : "text-muted-foreground"
              )}
            >
              <div
                className={cn(
                  "h-7 w-7 rounded-full flex items-center justify-center text-xs font-semibold border",
                  i < step
                    ? "bg-primary text-primary-foreground border-primary"
                    : i === step
                    ? "border-primary text-primary"
                    : "border-border text-muted-foreground"
                )}
              >
                {i < step ? <Check className="h-4 w-4" /> : i + 1}
              </div>
              <span className="hidden sm:inline">{s}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Step 0: Mode */}
      {step === 0 && (
        <Card>
          <CardHeader>
            <CardTitle>How do you want to create this assessment?</CardTitle>
            <CardDescription>
              AI Generate builds a full assessment from your course materials.
              Manual lets you add questions yourself.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {CREATION_MODES.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.value}
                  onClick={() => setMode(m.value as "ai" | "manual")}
                  className={cn(
                    "flex items-center gap-4 w-full p-4 rounded-lg border text-left transition-colors",
                    mode === m.value
                      ? "border-primary bg-primary/5"
                      : "border-border hover:bg-muted/50"
                  )}
                >
                  <div
                    className={cn(
                      "h-10 w-10 rounded-lg flex items-center justify-center shrink-0",
                      mode === m.value
                        ? "bg-primary/10 text-primary"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-medium text-sm">{m.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {m.description}
                    </p>
                  </div>
                  {m.value === "ai" && (
                    <Badge
                      variant="secondary"
                      className="ml-auto text-[10px] bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-400"
                    >
                      Recommended
                    </Badge>
                  )}
                </button>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Step 1: Type (both modes) */}
      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle>Assessment type</CardTitle>
            <CardDescription>
              What kind of assessment are you creating for {courseName}?
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {ASSESSMENT_TYPES.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.value}
                  onClick={() => setType(t.value)}
                  className={cn(
                    "flex items-center gap-4 w-full p-4 rounded-lg border text-left transition-colors",
                    type === t.value
                      ? "border-primary bg-primary/5"
                      : "border-border hover:bg-muted/50"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-5 w-5 shrink-0",
                      type === t.value
                        ? "text-primary"
                        : "text-muted-foreground"
                    )}
                  />
                  <div>
                    <p className="font-medium text-sm">{t.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {t.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* ─── AI Mode Steps ─── */}

      {/* Step 2 (AI): Materials */}
      {mode === "ai" && step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Select materials
            </CardTitle>
            <CardDescription>
              Choose the course materials MasterAlp should use to generate questions.
              The AI will only create questions based on content in these
              materials.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MaterialSelector
              selectedIds={materialIds}
              onSelectionChange={setMaterialIds}
              courseId={courseId}
            />
          </CardContent>
        </Card>
      )}

      {/* Step 3 (AI): Guidance */}
      {mode === "ai" && step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5" />
              Guidance
            </CardTitle>
            <CardDescription>
              Help MasterAlp understand what you want. These answers shape the
              assessment — you don&apos;t need to fill everything.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label>
                What are the most important topics to assess?
              </Label>
              <Textarea
                value={importantTopics}
                onChange={(e) => setImportantTopics(e.target.value)}
                placeholder="e.g. Photosynthesis, cellular respiration, ATP cycle..."
                rows={2}
              />
            </div>

            <div className="space-y-2">
              <Label>Level of rigor</Label>
              <div className="grid grid-cols-2 gap-2">
                {RIGOR_LEVELS.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    onClick={() => setRigorLevel(r.value)}
                    className={cn(
                      "p-3 rounded-lg border text-left transition-colors",
                      rigorLevel === r.value
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted/50"
                    )}
                  >
                    <p className="text-sm font-medium">{r.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>What should this emphasize?</Label>
              <div className="flex flex-wrap gap-2">
                {EMPHASIS_OPTIONS.map((e) => (
                  <button
                    key={e.value}
                    type="button"
                    onClick={() =>
                      toggleArrayItem(emphasisAreas, e.value, setEmphasisAreas)
                    }
                    className={cn(
                      "px-3 py-1.5 rounded-full border text-xs font-medium transition-colors",
                      emphasisAreas.includes(e.value)
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:bg-muted/50"
                    )}
                  >
                    {e.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Topics to definitely include</Label>
                <Textarea
                  value={requiredTopics}
                  onChange={(e) => setRequiredTopics(e.target.value)}
                  placeholder="Topics that must appear..."
                  rows={2}
                />
              </div>
              <div className="space-y-2">
                <Label>Topics to exclude</Label>
                <Textarea
                  value={excludedTopics}
                  onChange={(e) => setExcludedTopics(e.target.value)}
                  placeholder="Topics to skip..."
                  rows={2}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Question types</Label>
              <div className="flex flex-wrap gap-2">
                {QUESTION_TYPES.map((qt) => (
                  <button
                    key={qt.value}
                    type="button"
                    onClick={() =>
                      toggleArrayItem(
                        questionTypes,
                        qt.value,
                        setQuestionTypes
                      )
                    }
                    className={cn(
                      "px-3 py-1.5 rounded-full border text-xs font-medium transition-colors",
                      questionTypes.includes(qt.value)
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-muted-foreground hover:bg-muted/50"
                    )}
                  >
                    {qt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Difficulty distribution</Label>
              <div className="grid grid-cols-2 gap-2">
                {DIFFICULTY_DISTRIBUTIONS.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setDifficultyDist(d.value)}
                    className={cn(
                      "p-3 rounded-lg border text-left transition-colors",
                      difficultyDist === d.value
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted/50"
                    )}
                  >
                    <p className="text-sm font-medium">{d.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {d.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="questionCount">
                Number of questions
              </Label>
              <Input
                id="questionCount"
                type="number"
                min={3}
                max={100}
                value={questionCount}
                onChange={(e) => setQuestionCount(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>
                Common mistakes students make (optional)
              </Label>
              <Textarea
                value={commonMistakes}
                onChange={(e) => setCommonMistakes(e.target.value)}
                placeholder="e.g. Students often confuse mitosis and meiosis, mix up ATP and ADP..."
                rows={2}
              />
            </div>

            <div className="space-y-2">
              <Label>Anything else? (optional)</Label>
              <Textarea
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
                placeholder="Any other guidance for the AI..."
                rows={2}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 4 (AI): Policy / Rules */}
      {mode === "ai" && step === 4 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              Policy & rules
            </CardTitle>
            <CardDescription>
              Set constraints for how the assessment should be generated. These
              are applied as hard rules.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label>Assessment style (optional)</Label>
              <Input
                value={assessmentStyle}
                onChange={(e) => setAssessmentStyle(e.target.value)}
                placeholder="e.g. Open-note, closed-book, take-home..."
              />
            </div>

            <div className="space-y-3">
              <Label>Rules</Label>
              <div className="space-y-2">
                {[
                  {
                    key: "noTrickQuestions",
                    label: "No trick questions — every question must be fair",
                    value: noTrickQuestions,
                    setter: setNoTrickQuestions,
                  },
                  {
                    key: "avoidUntaughtContent",
                    label:
                      "Only test content from the selected materials",
                    value: avoidUntaughtContent,
                    setter: setAvoidUntaughtContent,
                  },
                  {
                    key: "alignToSyllabus",
                    label: "Align question order to material progression",
                    value: alignToSyllabus,
                    setter: setAlignToSyllabus,
                  },
                  {
                    key: "emphasizeApplication",
                    label:
                      "Emphasize application over memorization",
                    value: emphasizeApplication,
                    setter: setEmphasizeApplication,
                  },
                  {
                    key: "includeCumulativeReview",
                    label: "Include cumulative / cross-topic questions",
                    value: includeCumulativeReview,
                    setter: setIncludeCumulativeReview,
                  },
                ].map((rule) => (
                  <button
                    key={rule.key}
                    type="button"
                    onClick={() => rule.setter(!rule.value)}
                    className={cn(
                      "flex items-center gap-3 w-full p-3 rounded-lg border text-left transition-colors",
                      rule.value
                        ? "border-primary/30 bg-primary/5"
                        : "border-border hover:bg-muted/50"
                    )}
                  >
                    <div
                      className={cn(
                        "flex h-5 w-5 items-center justify-center rounded border transition-colors shrink-0",
                        rule.value
                          ? "bg-primary border-primary text-primary-foreground"
                          : "border-border"
                      )}
                    >
                      {rule.value && <Check className="h-3 w-3" />}
                    </div>
                    <span className="text-sm">{rule.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Grading philosophy (optional)</Label>
              <Textarea
                value={gradingPhilosophy}
                onChange={(e) => setGradingPhilosophy(e.target.value)}
                placeholder="e.g. Partial credit for reasoning, focus on process not just answers..."
                rows={2}
              />
            </div>

            <div className="space-y-2">
              <Label>Additional rules (optional)</Label>
              <Textarea
                value={additionalRules}
                onChange={(e) => setAdditionalRules(e.target.value)}
                placeholder="Any other rules or constraints..."
                rows={2}
              />
            </div>

            <Separator />

            <div className="space-y-4">
              <Label className="text-base">Assessment details</Label>

              <div className="space-y-2">
                <Label htmlFor="ai-title">Title (optional — auto-generated if blank)</Label>
                <Input
                  id="ai-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={`e.g. ${courseName.split("—")[0].trim()} ${type === "EXAM" ? "Test" : type === "BENCHMARK" ? "Benchmark" : "Quiz"}`}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="ai-timeLimit" className="flex items-center gap-2">
                    <Timer className="h-4 w-4" />
                    Time limit (minutes)
                  </Label>
                  <Input
                    id="ai-timeLimit"
                    type="number"
                    min={1}
                    value={timeLimit}
                    onChange={(e) => setTimeLimit(e.target.value)}
                    placeholder="No limit"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ai-closesAt">Close date</Label>
                  <Input
                    id="ai-closesAt"
                    type="datetime-local"
                    value={closesAt}
                    onChange={(e) => setClosesAt(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 5 (AI): Preview plan */}
      {mode === "ai" && step === 5 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5" />
              Preview the question plan
            </CardTitle>
            <CardDescription>
              MasterAlp plans exactly which questions it will generate before
              spending tokens. The plan below is deterministic — it IS what
              you&apos;ll get.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {planLoading && (
              <div className="flex items-center gap-2 py-6">
                <Loader2 className="h-4 w-4 animate-spin text-violet-500" />
                <p className="text-sm text-muted-foreground">
                  Reading materials & planning slots…
                </p>
              </div>
            )}
            {planError && !planLoading && (
              <div className="flex items-start gap-2 text-destructive">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <div className="space-y-2">
                  <p className="text-sm font-medium">Plan preview failed</p>
                  <p className="text-xs">{planError}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setPlanPreview(null);
                      setPlanKeyAtFetch(null);
                      setPlanError(null);
                    }}
                  >
                    Retry
                  </Button>
                </div>
              </div>
            )}
            {!planLoading && !planError && planPreview && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary" className="text-xs">
                    {planPreview.slots.length} slots
                  </Badge>
                  {Object.entries(planPreview.distribution.byType)
                    .filter(([, v]) => v > 0)
                    .map(([k, v]) => (
                      <Badge key={k} variant="outline" className="text-xs">
                        {v}{" "}
                        {QUESTION_TYPES.find((q) => q.value === k)?.label ?? k}
                      </Badge>
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    Difficulty:
                  </span>
                  {(["EASY", "MEDIUM", "HARD"] as const).map((d) => (
                    <Badge
                      key={d}
                      variant="outline"
                      className={cn(
                        "text-xs",
                        d === "EASY" && "border-emerald-500/40",
                        d === "MEDIUM" && "border-amber-500/40",
                        d === "HARD" && "border-rose-500/40"
                      )}
                    >
                      {planPreview.distribution.byDifficulty[d] ?? 0}{" "}
                      {d.toLowerCase()}
                    </Badge>
                  ))}
                </div>

                {/* Bloom ladder */}
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">
                    Cognitive levels
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {Object.entries(planPreview.distribution.bloomLadder)
                      .filter(([, v]) => v > 0)
                      .map(([k, v]) => (
                        <Badge key={k} variant="secondary" className="text-xs">
                          {v} · {k.toLowerCase()}
                        </Badge>
                      ))}
                  </div>
                </div>

                {/* Required-topic coverage */}
                {planPreview.distribution.requiredTopicCoverage.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">
                      Required topic coverage
                    </p>
                    <ul className="space-y-0.5 text-sm">
                      {planPreview.distribution.requiredTopicCoverage.map(
                        (r) => (
                          <li
                            key={r.topic}
                            className={cn(
                              "flex items-center gap-2",
                              r.covered
                                ? "text-foreground"
                                : "text-muted-foreground"
                            )}
                          >
                            {r.covered ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                            )}
                            <span>{r.topic}</span>
                            {!r.covered && (
                              <span className="text-xs">
                                · no matching unit
                              </span>
                            )}
                          </li>
                        )
                      )}
                    </ul>
                  </div>
                )}

                {/* Warnings */}
                {planPreview.warnings.length > 0 && (
                  <div className="space-y-1">
                    {planPreview.warnings.map((w, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-2 text-warning dark:text-amber-400"
                      >
                        <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                        <p className="text-xs">{w}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Slot list */}
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => setPlanExpanded((v) => !v)}
                    className="text-xs text-muted-foreground hover:text-foreground"
                  >
                    {planExpanded ? "Hide" : "Show"} slot list (
                    {planPreview.slots.length})
                  </button>
                  {planExpanded && (
                    <ul className="rounded-md border divide-y text-sm max-h-96 overflow-y-auto">
                      {planPreview.slots.map((s) => (
                        <li
                          key={s.slotId}
                          className="px-3 py-2 flex items-start gap-2"
                        >
                          <span className="text-xs text-muted-foreground w-6 shrink-0">
                            {s.order + 1}.
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className="text-[10px] uppercase"
                              >
                                {s.type.replace("_", " ")}
                              </Badge>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px]",
                                  s.difficulty === "EASY" &&
                                    "border-emerald-500/40",
                                  s.difficulty === "MEDIUM" &&
                                    "border-amber-500/40",
                                  s.difficulty === "HARD" &&
                                    "border-rose-500/40"
                                )}
                              >
                                {s.difficulty.toLowerCase()}
                              </Badge>
                              {s.rigorBoost >= 2 && (
                                <Badge
                                  variant="secondary"
                                  className="text-[10px]"
                                >
                                  rigor+{s.rigorBoost}
                                </Badge>
                              )}
                              {s.emphasisArea && (
                                <Badge
                                  variant="secondary"
                                  className="text-[10px]"
                                >
                                  {s.emphasisArea.toLowerCase()}
                                </Badge>
                              )}
                              {s.isReuse && (
                                <Badge
                                  variant="secondary"
                                  className="text-[10px]"
                                >
                                  reused · {s.angle}
                                </Badge>
                              )}
                              {s.requiredTopic && (
                                <Badge
                                  variant="secondary"
                                  className="text-[10px] bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-400"
                                >
                                  required · {s.requiredTopic}
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs mt-0.5">
                              {s.unit.title}
                              {s.unit.topic && (
                                <span className="text-muted-foreground">
                                  {" "}
                                  · {s.unit.topic}
                                </span>
                              )}
                            </p>
                          </div>
                          <span className="text-xs text-muted-foreground shrink-0">
                            {s.points} pt
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPlanPreview(null);
                      setPlanKeyAtFetch(null);
                    }}
                  >
                    Rebuild plan
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Change any earlier field to invalidate this plan.
                  </p>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Step 6 (AI): Review */}
      {mode === "ai" && step === 6 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5" />
              Review & generate
            </CardTitle>
            <CardDescription>
              MasterAlp will generate your assessment from the selected materials
              using your guidance and rules.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-muted-foreground mb-1">Type</p>
                <Badge variant="secondary" className="capitalize">
                  {type === "EXAM" ? "test" : type.toLowerCase()}
                </Badge>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Questions</p>
                <p className="text-sm font-medium">{questionCount}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Materials</p>
                <p className="text-sm font-medium">
                  {materialIds.length} selected
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Rigor</p>
                <p className="text-sm font-medium capitalize">
                  {rigorLevel.toLowerCase()}
                </p>
              </div>
              {emphasisAreas.length > 0 && (
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground mb-1">
                    Emphasis
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {emphasisAreas.map((e) => (
                      <Badge key={e} variant="outline" className="text-xs">
                        {EMPHASIS_OPTIONS.find((o) => o.value === e)?.label}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              {questionTypes.length > 0 && (
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground mb-1">
                    Question types
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {questionTypes.map((qt) => (
                      <Badge key={qt} variant="outline" className="text-xs">
                        {QUESTION_TYPES.find((q) => q.value === qt)?.label}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              {importantTopics && (
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground mb-1">
                    Key topics
                  </p>
                  <p className="text-sm">{importantTopics}</p>
                </div>
              )}
            </div>

            <Separator />

            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Rules applied</p>
              <div className="flex flex-wrap gap-1">
                {noTrickQuestions && (
                  <Badge variant="secondary" className="text-xs">
                    No trick questions
                  </Badge>
                )}
                {avoidUntaughtContent && (
                  <Badge variant="secondary" className="text-xs">
                    Materials-only content
                  </Badge>
                )}
                {alignToSyllabus && (
                  <Badge variant="secondary" className="text-xs">
                    Follows material order
                  </Badge>
                )}
                {emphasizeApplication && (
                  <Badge variant="secondary" className="text-xs">
                    Application emphasis
                  </Badge>
                )}
              </div>
            </div>

            {generationResult && (
              <>
                <Separator />
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-success dark:text-green-400">
                    <Check className="h-4 w-4" />
                    <p className="text-sm font-medium">
                      Generated {generationResult.questionsGenerated} questions
                    </p>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {generationResult.generationSummary}
                  </p>
                  {generationResult.warnings.length > 0 && (
                    <div className="space-y-1">
                      {generationResult.warnings.map((w, i) => (
                        <div
                          key={i}
                          className="flex items-start gap-2 text-warning dark:text-amber-400"
                        >
                          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                          <p className="text-xs">{w}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* ─── Manual Mode Steps ─── */}

      {/* Step 2 (Manual): Details */}
      {mode === "manual" && step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle>Assessment details</CardTitle>
            <CardDescription>
              Give your {type.toLowerCase()} a name and optional instructions.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="title">Title</Label>
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={`e.g. Midterm ${type.charAt(0) + type.slice(1).toLowerCase()}`}
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="instructions">Instructions (optional)</Label>
              <Textarea
                id="instructions"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Any special instructions for students..."
                rows={3}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3 (Manual): Options */}
      {mode === "manual" && step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle>Options</CardTitle>
            <CardDescription>
              Configure time limits and scheduling.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label
                htmlFor="m-timeLimit"
                className="flex items-center gap-2"
              >
                <Timer className="h-4 w-4" />
                Time limit (minutes)
              </Label>
              <Input
                id="m-timeLimit"
                type="number"
                min={1}
                value={timeLimit}
                onChange={(e) => setTimeLimit(e.target.value)}
                placeholder="No time limit"
              />
            </div>
            <div className="space-y-2">
              <Label
                htmlFor="m-closesAt"
                className="flex items-center gap-2"
              >
                <BookOpen className="h-4 w-4" />
                Close date (optional)
              </Label>
              <Input
                id="m-closesAt"
                type="datetime-local"
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Students won&apos;t be able to start new attempts after this
                date.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 4 (Manual): Review */}
      {mode === "manual" && step === 4 && (
        <Card>
          <CardHeader>
            <CardTitle>Review</CardTitle>
            <CardDescription>
              Confirm your assessment details before creating.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-muted-foreground mb-1">Type</p>
                <Badge variant="secondary" className="capitalize">
                  {type.toLowerCase()}
                </Badge>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Course</p>
                <p className="text-sm font-medium">{courseName}</p>
              </div>
              <div className="col-span-2">
                <p className="text-xs text-muted-foreground mb-1">Title</p>
                <p className="text-sm font-medium">{title}</p>
              </div>
              {instructions && (
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground mb-1">
                    Instructions
                  </p>
                  <p className="text-sm">{instructions}</p>
                </div>
              )}
              {timeLimit && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">
                    Time limit
                  </p>
                  <p className="text-sm font-medium">{timeLimit} minutes</p>
                </div>
              )}
              {closesAt && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Closes</p>
                  <p className="text-sm font-medium">
                    {new Date(closesAt).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Streaming generation progress */}
      {creating && progress && (
        <Card className="mt-6 border-violet-500/30 bg-violet-500/5">
          <CardContent className="py-4 space-y-3">
            <div className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-violet-500" />
              <p className="text-sm font-semibold">Generating assessment…</p>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-violet-500/10">
              <div
                className="h-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all duration-500"
                style={{ width: `${Math.round(progress.fraction * 100)}%` }}
              />
            </div>
            <ul className="space-y-1.5 mt-1">
              {progress.stages.map((s) => (
                <li
                  key={s.key}
                  className={cn(
                    "flex items-start gap-2 text-sm",
                    s.done ? "text-foreground" : "text-muted-foreground"
                  )}
                >
                  <div
                    className={cn(
                      "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                      s.done
                        ? "bg-violet-500 border-violet-500 text-white"
                        : "border-border"
                    )}
                  >
                    {s.done && <Check className="h-2.5 w-2.5" />}
                  </div>
                  <div className="min-w-0">
                    <span>{s.label}</span>
                    {s.detail && (
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        · {s.detail}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Navigation */}
      <div className="flex items-center justify-between mt-6">
        <Button
          variant="outline"
          onClick={() => setStep((s) => s - 1)}
          disabled={step === 0 || creating}
        >
          <ChevronLeft className="h-4 w-4 mr-1" />
          Back
        </Button>

        {step < steps.length - 1 ? (
          <Button
            onClick={() => setStep((s) => s + 1)}
            disabled={!canProceed()}
          >
            Next
            <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        ) : mode === "ai" ? (
          <Button
            onClick={handleAIGenerate}
            disabled={creating}
            className="bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700"
          >
            {creating ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 mr-2" />
                Generate assessment
              </>
            )}
          </Button>
        ) : (
          <Button onClick={handleManualCreate} disabled={creating}>
            {creating && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Create assessment
          </Button>
        )}
      </div>
    </div>
  );
}
