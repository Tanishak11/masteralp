"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { useStartSession } from "@/hooks/use-session";
import { ConceptPath } from "@/components/features/study-plan/concept-path";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  BookOpen,
  ArrowRight,
  Search,
  Loader2,
  ChevronRight,
  Sparkles,
  RotateCcw,
  CheckCircle2,
} from "lucide-react";

export default function StudyPage() {
  const router = useRouter();
  const { data: smartView, isLoading } = useStudyPlan();
  const startSession = useStartSession();
  const [search, setSearch] = useState("");
  const [flashcardMode, setFlashcardMode] = useState(false);
  const [flashcardIndex, setFlashcardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  if (isLoading || !smartView) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 rounded-lg" />
        <Skeleton className="h-48 rounded-lg" />
        <div className="space-y-2">
          <Skeleton className="h-14 rounded-lg" />
          <Skeleton className="h-14 rounded-lg" />
          <Skeleton className="h-14 rounded-lg" />
        </div>
      </div>
    );
  }

  const plan = smartView.plans[0];
  if (!plan) {
    return (
      <div className="py-20 text-center space-y-3">
        <BookOpen className="h-8 w-8 text-muted-foreground mx-auto" />
        <p className="text-sm text-muted-foreground">Upload course materials to unlock study topics.</p>
        <Button variant="outline" size="sm" onClick={() => router.push("/student/materials")}>
          Upload materials
        </Button>
      </div>
    );
  }

  // Build topic list from mastery data
  const topics = smartView.topicMastery
    .filter((t) => t.courseId === plan.course.id)
    .sort((a, b) => a.topicName.localeCompare(b.topicName));

  const filteredTopics = search.trim()
    ? topics.filter((t) =>
        t.topicName.toLowerCase().includes(search.toLowerCase()),
      )
    : topics;

  // Flashcard data from missions with explanations
  const flashcards = plan.missions
    .filter((m) => m.explanation)
    .map((m) => ({
      front: m.title.replace(/^(Fix|Learn|Practice|Review|Master):\s*/i, ""),
      back: m.explanation!,
    }));

  const currentFlashcard = flashcards[flashcardIndex];

  async function startTopicSession(topicName: string) {
    try {
      const state = await startSession.mutateAsync({
        topicName,
        courseId: plan.course.id,
      });
      router.push(`/student/study-plan/session/${state.id}`);
    } catch {
      /* failed */
    }
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Study</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Browse any topic, start a session, or review with flashcards.
        </p>
      </div>

      {/* Concept map */}
      {plan.course.id && (
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground px-1">
            Concept map
          </p>
          <ConceptPath courseId={plan.course.id} maxNodes={16} />
        </div>
      )}

      {/* Flashcard review */}
      {flashcards.length >= 3 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <p className="text-xs font-medium text-muted-foreground">
              Flashcard review
            </p>
            {flashcardMode && (
              <span className="text-xs text-muted-foreground tabular-nums">
                {flashcardIndex + 1} / {flashcards.length}
              </span>
            )}
          </div>

          {flashcardMode && currentFlashcard ? (
            <div className="space-y-3">
              <button
                onClick={() => setFlipped((f) => !f)}
                className="w-full rounded-xl border border-border/40 bg-card p-8 text-center transition-all hover:shadow-sm min-h-[140px] flex items-center justify-center"
              >
                <AnimatePresence mode="wait">
                  <motion.p
                    key={flipped ? "back" : "front"}
                    initial={{ opacity: 0, rotateX: 90 }}
                    animate={{ opacity: 1, rotateX: 0 }}
                    exit={{ opacity: 0, rotateX: -90 }}
                    transition={{ duration: 0.2 }}
                    className={cn(
                      "leading-relaxed max-w-md",
                      flipped
                        ? "text-sm text-muted-foreground"
                        : "text-base font-semibold",
                    )}
                  >
                    {flipped ? currentFlashcard.back : currentFlashcard.front}
                  </motion.p>
                </AnimatePresence>
              </button>

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    setFlipped(false);
                    setFlashcardIndex((i) =>
                      i > 0 ? i - 1 : flashcards.length - 1,
                    );
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                  Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => setFlipped((f) => !f)}
                >
                  {flipped ? "Show term" : "Show answer"}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => {
                    setFlipped(false);
                    setFlashcardIndex((i) =>
                      i < flashcards.length - 1 ? i + 1 : 0,
                    );
                  }}
                >
                  Next
                  <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                </Button>
              </div>

              <Button
                variant="ghost"
                size="sm"
                className="w-full text-xs"
                onClick={() => {
                  setFlashcardMode(false);
                  setFlashcardIndex(0);
                  setFlipped(false);
                }}
              >
                Exit flashcards
              </Button>
            </div>
          ) : (
            <button
              onClick={() => setFlashcardMode(true)}
              className="flex items-center gap-3 w-full rounded-lg border border-border/40 bg-card px-4 py-3 text-left hover:bg-muted/30 transition-colors"
            >
              <Sparkles className="h-4 w-4 text-primary shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-medium">
                  Review {flashcards.length} flashcards
                </p>
                <p className="text-xs text-muted-foreground">
                  Key concepts from your course materials
                </p>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </button>
          )}
        </div>
      )}

      {/* Search + topic list */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search topics..."
            className="w-full rounded-lg border border-border/40 bg-card pl-9 pr-4 py-2.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>

        {filteredTopics.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            {search ? "No topics match your search." : "No topics found for this course."}
          </p>
        ) : (
          <div className="rounded-lg border border-border/40 bg-card divide-y divide-border/40">
            {filteredTopics.map((topic) => {
              const masteryPct = Math.round(topic.readinessScore);
              return (
                <button
                  key={topic.topicName}
                  onClick={() => startTopicSession(topic.topicName)}
                  disabled={startSession.isPending}
                  className="flex items-center gap-3 w-full px-4 py-3 text-left hover:bg-muted/30 transition-colors"
                >
                  {/* Mastery indicator */}
                  <div className="relative h-8 w-8 shrink-0">
                    <svg className="h-8 w-8 -rotate-90" viewBox="0 0 36 36">
                      <circle
                        cx="18"
                        cy="18"
                        r="15"
                        fill="none"
                        stroke="currentColor"
                        className="text-muted/30"
                        strokeWidth="3"
                      />
                      <circle
                        cx="18"
                        cy="18"
                        r="15"
                        fill="none"
                        stroke="currentColor"
                        className={cn(
                          masteryPct >= 80
                            ? "text-emerald-500"
                            : masteryPct >= 40
                              ? "text-primary"
                              : "text-muted-foreground",
                        )}
                        strokeWidth="3"
                        strokeDasharray={`${(masteryPct / 100) * 94.2} 94.2`}
                        strokeLinecap="round"
                      />
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold tabular-nums">
                      {masteryPct}
                    </span>
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {topic.topicName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {topic.practiceCount > 0
                        ? `${topic.practiceCount} practice${topic.practiceCount !== 1 ? "s" : ""}`
                        : "Not practiced yet"}
                    </p>
                  </div>

                  {masteryPct >= 80 && (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  )}

                  <ChevronRight className="h-4 w-4 text-muted-foreground/40 shrink-0" />
                </button>
              );
            })}
          </div>
        )}

        <p className="text-xs text-muted-foreground text-center px-4">
          Tap any topic to start an AI-generated study session — no assessment required.
        </p>
      </div>
    </div>
  );
}
