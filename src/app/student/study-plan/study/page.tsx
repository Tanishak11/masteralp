"use client";

import { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Sparkles, Brain } from "lucide-react";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { useStartSession } from "@/hooks/use-session";
import { useConceptGraph } from "@/hooks/use-concept-graph";
import { ConceptGraph } from "@/components/features/study-plan/concept-graph";
import { ConceptDetailDrawer } from "@/components/features/study-plan/concept-detail-drawer";
import { TutorChat } from "@/components/features/study-plan/tutor-chat";
import { FlashcardReview } from "@/components/features/study-plan/flashcard-review";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ConceptNode } from "@/lib/services/concept-graph";

// ── Mastery Path → Study tab (revamped) ────────────────────────────────
//
// Three surfaces on one page:
//   1. 2D concept graph (ReactFlow) — click a node → slide-in drawer
//      with Learn / Flashcards / Worked Example tabs
//   2. Flashcard review — SM-2 spaced repetition; always visible so the
//      student sees how many cards are due
//   3. AI tutor chat — always visible, auto-scopes to the clicked concept
//
// The old flat topic list (with mastery rings) was removed. The new
// concept graph + chat combo replaces it.

type Mode = "browse" | "flashcards-fullscreen";

export default function StudyPage() {
  const router = useRouter();
  const { data: smartView, isLoading } = useStudyPlan();
  const startSession = useStartSession();

  const [selectedConceptId, setSelectedConceptId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("browse");

  const plan = smartView?.plans[0];
  const courseId = plan?.course.id ?? null;

  // Pull the graph to resolve selectedConceptId → full ConceptNode for the
  // drawer and tutor scope. Hook is safe to call with null courseId (it no-ops).
  const { data: graph } = useConceptGraph(courseId ?? "");

  const selectedConcept: ConceptNode | null = useMemo(() => {
    if (!graph || !selectedConceptId) return null;
    return graph.nodes.find((n) => n.id === selectedConceptId) ?? null;
  }, [graph, selectedConceptId]);

  async function startTopicSession(topicName: string) {
    if (!courseId) return;
    try {
      const state = await startSession.mutateAsync({ topicName, courseId });
      router.push(`/student/study-plan/session/${state.id}`);
    } catch {
      /* handled by hook */
    }
  }

  if (isLoading || !smartView) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48 rounded" />
        <Skeleton className="h-[420px] rounded-xl" />
        <div className="grid md:grid-cols-2 gap-4">
          <Skeleton className="h-80 rounded-xl" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!plan || !courseId) {
    return (
      <div className="py-20 text-center space-y-3">
        <BookOpen className="h-8 w-8 text-muted-foreground mx-auto" />
        <p className="text-sm text-muted-foreground">
          Upload course materials to unlock the study tab.
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.push("/student/materials")}
        >
          Upload materials
        </Button>
      </div>
    );
  }

  // Full-screen flashcard mode — takes over the page.
  if (mode === "flashcards-fullscreen") {
    return (
      <div className="max-w-2xl mx-auto space-y-4">
        <FlashcardReview
          courseId={courseId}
          onClose={() => setMode("browse")}
        />
      </div>
    );
  }

  return (
    <>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Study</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Explore {plan.course.code ?? plan.course.title} concepts, review with flashcards,
              and ask the AI anything.
            </p>
          </div>
        </div>

        {/* Concept graph */}
        <section className="space-y-2">
          <div className="flex items-center gap-2 px-1">
            <Brain className="h-4 w-4 text-muted-foreground" />
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Concept map
            </p>
            {graph && (
              <span className="text-xs text-muted-foreground">
                · {graph.masteredCount} of {graph.totalCount} mastered
              </span>
            )}
          </div>
          <ConceptGraph
            courseId={courseId}
            selectedConceptId={selectedConceptId}
            onSelect={setSelectedConceptId}
          />
          <p className="text-xs text-muted-foreground px-1">
            Click a concept to see flashcards, a worked example, and ask the AI about it.
          </p>
        </section>

        {/* Two-column: flashcards + always-visible AI chat */}
        <section className="grid md:grid-cols-5 gap-4">
          {/* Flashcards panel (2/5) */}
          <Card className="md:col-span-2">
            <CardHeader>
              <CardTitle className="font-semibold flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                Flashcard review
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Spaced repetition on the concepts you&rsquo;ve seen — due cards surface first.
              </p>
            </CardHeader>
            <CardContent>
              <FlashcardSummary
                courseId={courseId}
                onOpen={() => setMode("flashcards-fullscreen")}
              />
            </CardContent>
          </Card>

          {/* AI tutor chat (3/5) */}
          <div className="md:col-span-3">
            <TutorChat
              courseId={courseId}
              scopedConcept={
                selectedConcept
                  ? { id: selectedConcept.id, name: selectedConcept.name }
                  : null
              }
              onClearScope={() => setSelectedConceptId(null)}
              onStartSession={startTopicSession}
              className="h-full"
            />
          </div>
        </section>
      </div>

      {/* Concept detail drawer — opens over the page */}
      <ConceptDetailDrawer
        courseId={courseId}
        concept={selectedConcept}
        onClose={() => setSelectedConceptId(null)}
        onStartSession={startTopicSession}
      />
    </>
  );
}

// ── Inline flashcard summary (fetches /due stats + CTA) ────────────────

function FlashcardSummary({
  courseId,
  onOpen,
}: {
  courseId: string;
  onOpen: () => void;
}) {
  const [stats, setStats] = useState<{ dueNow: number; totalCards: number } | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  // Lightweight one-shot fetch so this card shows live counts without a
  // dedicated hook. Runs on mount and whenever the course changes;
  // useEffect (not useMemo!) is correct here — memo runs during render.
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/student/flashcards/${courseId}/due?limit=1`,
        );
        if (!res.ok) throw new Error();
        const data = (await res.json()) as {
          stats: { dueNow: number; totalCards: number };
        };
        if (!cancelled) setStats(data.stats);
      } catch {
        if (!cancelled) setStats({ dueNow: 0, totalCards: 0 });
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  if (loading) {
    return <Skeleton className="h-24 rounded-lg" />;
  }

  const empty = !stats || stats.totalCards === 0;
  const due = stats?.dueNow ?? 0;

  return (
    <div className="space-y-3">
      <div className="flex items-baseline gap-2">
        <span className="text-3xl font-bold tabular-nums">
          {empty ? "0" : due}
        </span>
        <span className="text-sm text-muted-foreground">
          {empty
            ? "cards yet"
            : `${due === 1 ? "card" : "cards"} due now of ${stats?.totalCards ?? 0}`}
        </span>
      </div>
      <Button onClick={onOpen} className="w-full">
        <Sparkles className="h-4 w-4 mr-2" />
        {empty ? "Generate my first deck" : due > 0 ? "Start review" : "Review anyway"}
      </Button>
    </div>
  );
}
