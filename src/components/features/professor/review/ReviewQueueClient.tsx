"use client";

import { useCallback, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Check, X, BookOpen, HelpCircle, Globe } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type MaterialCandidate = {
  id: string;
  title: string;
  content: string;
  provenanceLevel: number;
  helpfulRatings: number;
  sourceMessageId: string | null;
  createdAt: string;
};

type QuestionCandidate = {
  id: string;
  conceptId: string;
  concept: { name: string };
  draftQuestion: {
    questionText?: string;
    options?: string[] | null;
    answerKey?: { kind: string; value: number | string };
    rubric?: string[];
  };
  criticVerdict: {
    verdict: string;
    confidence: number;
    summary: string;
  } | null;
  irtSeed: {
    irtDifficulty: number;
    irtDiscrimination: number;
    responseCount: number;
  } | null;
  responseCount: number;
  lowPriorCorrectCount: number;
  createdAt: string;
};

type AdoptionInvite = {
  sourceCourseId: string;
  sourceCourseTitle: string;
  sourceConceptName: string;
  targetConceptName: string;
  similarityScore: number;
  approvedQuestionCount: number;
};

type ReviewQueueData = {
  summary: { pendingMaterials: number; pendingQuestions: number };
  materials: MaterialCandidate[];
  questions: QuestionCandidate[];
  adoptionInvites: AdoptionInvite[];
};

type Tab = "materials" | "questions" | "adoption";

interface Props {
  courseId: string;
  initialData: ReviewQueueData;
}

export function ReviewQueueClient({ courseId, initialData }: Props) {
  const [tab, setTab] = useState<Tab>("materials");
  const [data, setData] = useState<ReviewQueueData>(initialData);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const refresh = useCallback(() => {
    startTransition(async () => {
      const res = await fetch(
        `/api/professor/courses/${courseId}/review`,
        { cache: "no-store" },
      );
      if (res.ok) {
        const next = (await res.json()) as ReviewQueueData;
        setData(next);
      }
    });
  }, [courseId]);

  const setBusy = (id: string, busy: boolean) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const act = useCallback(
    async (
      candidateId: string,
      type: "material" | "question",
      action: "approve" | "reject",
    ) => {
      setBusy(candidateId, true);
      try {
        const res = await fetch(
          `/api/professor/courses/${courseId}/review/${candidateId}/${action}?type=${type}`,
          { method: "POST" },
        );
        if (!res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          alert(j.error ?? `Server returned ${res.status}`);
          return;
        }
        // Optimistic local update
        setData((prev) => {
          if (type === "material") {
            return {
              ...prev,
              materials: prev.materials.filter((m) => m.id !== candidateId),
              summary: {
                ...prev.summary,
                pendingMaterials: Math.max(0, prev.summary.pendingMaterials - 1),
              },
            };
          }
          return {
            ...prev,
            questions: prev.questions.filter((q) => q.id !== candidateId),
            summary: {
              ...prev.summary,
              pendingQuestions: Math.max(0, prev.summary.pendingQuestions - 1),
            },
          };
        });
        router.refresh();
      } finally {
        setBusy(candidateId, false);
      }
    },
    [courseId, router],
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 border-b">
        <TabButton
          active={tab === "materials"}
          onClick={() => setTab("materials")}
          icon={<BookOpen className="h-4 w-4" />}
          label={`Materials (${data.summary.pendingMaterials})`}
        />
        <TabButton
          active={tab === "questions"}
          onClick={() => setTab("questions")}
          icon={<HelpCircle className="h-4 w-4" />}
          label={`Questions (${data.summary.pendingQuestions})`}
        />
        <TabButton
          active={tab === "adoption"}
          onClick={() => setTab("adoption")}
          icon={<Globe className="h-4 w-4" />}
          label={`Adopt from other courses (${data.adoptionInvites.length})`}
        />
        <div className="ml-auto pr-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={refresh}
            disabled={isPending}
          >
            {isPending && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
            Refresh
          </Button>
        </div>
      </div>

      {tab === "materials" && (
        <div className="space-y-3">
          {data.materials.length === 0 ? (
            <EmptyTab
              title="No pending materials"
              description="When tutor explanations get 3+ helpful ratings and are grounded in your course material, they'll show up here for one-click promotion."
            />
          ) : (
            data.materials.map((m) => (
              <MaterialRow
                key={m.id}
                candidate={m}
                busy={busyIds.has(m.id)}
                onApprove={() => act(m.id, "material", "approve")}
                onReject={() => act(m.id, "material", "reject")}
              />
            ))
          )}
        </div>
      )}

      {tab === "questions" && (
        <div className="space-y-3">
          {data.questions.length === 0 ? (
            <EmptyTab
              title="No pending questions"
              description="Examiner-generated novel questions that meet the auto-approval bar promote silently. Anything below the bar — uncertain Critic, sparse psychometrics — lands here for review."
            />
          ) : (
            data.questions.map((q) => (
              <QuestionRow
                key={q.id}
                candidate={q}
                busy={busyIds.has(q.id)}
                onApprove={() => act(q.id, "question", "approve")}
                onReject={() => act(q.id, "question", "reject")}
              />
            ))
          )}
        </div>
      )}

      {tab === "adoption" && (
        <EmptyTab
          title="Cross-course adoption coming soon"
          description="Once concept embeddings ship, Atlas will surface well-stocked concepts from peer courses you could adopt with one click. For now, this tab stays empty."
        />
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition",
        active
          ? "border-primary text-foreground"
          : "border-transparent text-muted-foreground hover:text-foreground",
      ].join(" ")}
    >
      {icon}
      {label}
    </button>
  );
}

function EmptyTab({ title, description }: { title: string; description: string }) {
  return (
    <Card className="p-6 text-center text-sm text-muted-foreground">
      <p className="text-base font-medium text-foreground">{title}</p>
      <p className="mx-auto mt-1 max-w-md">{description}</p>
    </Card>
  );
}

function MaterialRow({
  candidate,
  busy,
  onApprove,
  onReject,
}: {
  candidate: MaterialCandidate;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="truncate font-medium">{candidate.title}</p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary">
              Provenance level {candidate.provenanceLevel}
            </Badge>
            <span>{candidate.helpfulRatings} helpful ratings</span>
            <span>•</span>
            <span>{new Date(candidate.createdAt).toLocaleDateString()}</span>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={onReject}
            disabled={busy}
          >
            <X className="mr-1 h-3 w-3" />
            Reject
          </Button>
          <Button size="sm" onClick={onApprove} disabled={busy}>
            {busy ? (
              <Loader2 className="mr-1 h-3 w-3 animate-spin" />
            ) : (
              <Check className="mr-1 h-3 w-3" />
            )}
            Approve
          </Button>
        </div>
      </div>
      <div className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-md bg-muted/50 p-3 text-sm">
        {candidate.content}
      </div>
    </Card>
  );
}

function QuestionRow({
  candidate,
  busy,
  onApprove,
  onReject,
}: {
  candidate: QuestionCandidate;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  const draft = candidate.draftQuestion;
  const correctIndex =
    draft.answerKey?.kind === "index" && typeof draft.answerKey.value === "number"
      ? draft.answerKey.value
      : null;
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="truncate font-medium">{candidate.concept.name}</p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{candidate.responseCount} responses</span>
            <span>•</span>
            <span>{candidate.lowPriorCorrectCount} low-prior correct</span>
            {candidate.criticVerdict && (
              <>
                <span>•</span>
                <Badge variant="secondary">
                  Critic: {candidate.criticVerdict.verdict}{" "}
                  ({(candidate.criticVerdict.confidence * 100).toFixed(0)}%)
                </Badge>
              </>
            )}
            {candidate.irtSeed && (
              <>
                <span>•</span>
                <Badge variant="outline">
                  IRT b={candidate.irtSeed.irtDifficulty.toFixed(2)}, a=
                  {candidate.irtSeed.irtDiscrimination.toFixed(2)}
                </Badge>
              </>
            )}
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={onReject}
            disabled={busy}
          >
            <X className="mr-1 h-3 w-3" />
            Reject
          </Button>
          <Button size="sm" onClick={onApprove} disabled={busy}>
            {busy ? (
              <Loader2 className="mr-1 h-3 w-3 animate-spin" />
            ) : (
              <Check className="mr-1 h-3 w-3" />
            )}
            Approve
          </Button>
        </div>
      </div>
      <div className="space-y-2 rounded-md bg-muted/50 p-3 text-sm">
        <p className="whitespace-pre-wrap">{draft.questionText}</p>
        {draft.options && draft.options.length > 0 && (
          <ul className="space-y-1">
            {draft.options.map((opt, i) => (
              <li
                key={i}
                className={[
                  "rounded border px-2 py-1 text-xs",
                  i === correctIndex
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                    : "bg-background",
                ].join(" ")}
              >
                <span className="mr-2 font-mono">
                  {String.fromCharCode(65 + i)}.
                </span>
                {opt}
                {i === correctIndex && (
                  <span className="ml-2 text-[10px] uppercase tracking-wide opacity-60">
                    correct
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
