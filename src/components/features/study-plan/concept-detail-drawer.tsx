"use client";

import { useState } from "react";
import { BookOpen, Sparkles, Calculator, Loader2, Play } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { FlashcardReview } from "./flashcard-review";
import { WorkedExample } from "./worked-example";
import type { ConceptNode } from "@/lib/services/concept-graph";

// ── Concept detail drawer ──────────────────────────────────────────────
//
// Right-side slide-in sheet opened when a student clicks a concept node
// on the graph. Three tabs: Learn (micro-lesson-style overview),
// Flashcards (spaced-repetition review scoped to this concept),
// and Worked Example.
//
// AI chat is NOT a tab here — clicking the node also auto-scopes the
// always-visible <TutorChat /> on the main page. One chat, one place.

interface ConceptDetailDrawerProps {
  courseId: string;
  concept: ConceptNode | null;
  onClose: () => void;
  onStartSession?: (conceptName: string) => void;
}

export function ConceptDetailDrawer({
  courseId,
  concept,
  onClose,
  onStartSession,
}: ConceptDetailDrawerProps) {
  // Reset tab to "learn" whenever a different concept is opened. Tying
  // `key={concept?.id}` to the Tabs component is cleaner than a useEffect
  // that would otherwise flag `react-hooks/set-state-in-effect`.
  const [tab, setTab] = useState("learn");
  const open = !!concept;

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full sm:max-w-xl p-0 flex flex-col">
        {concept && (
          <>
            <SheetHeader className="px-6 pt-6 pb-4 border-b">
              <div className="flex items-start gap-2.5 mb-2">
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[11px]",
                    concept.state === "mastered" && "border-success/40 text-success",
                    concept.state === "learning" && "border-primary/40 text-primary",
                    (concept.state === "needs_review" ||
                      concept.state === "overconfident") &&
                      "border-warning/40 text-warning",
                    concept.state === "locked" && "text-muted-foreground",
                  )}
                >
                  {labelFor(concept.state)}
                </Badge>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {Math.round(concept.mastery * 100)}% mastery
                </span>
              </div>
              <SheetTitle className="text-xl">{concept.name}</SheetTitle>
              <SheetDescription>
                {concept.hasMisconceptions
                  ? "You have a confident-but-wrong pattern here — let's fix it."
                  : concept.state === "mastered"
                    ? "You've got this one. Keep reviewing to retain it long-term."
                    : "Practice and review until you can explain this cold."}
              </SheetDescription>

              {/* Mastery bar */}
              <div className="mt-3 h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${Math.round(concept.mastery * 100)}%` }}
                />
              </div>

              {/* Start session CTA */}
              {onStartSession && concept.state !== "locked" && (
                <Button
                  onClick={() => onStartSession(concept.name)}
                  size="sm"
                  className="mt-4 w-full"
                >
                  <Play className="h-3.5 w-3.5 mr-2" />
                  Start a practice session on {concept.name}
                </Button>
              )}
            </SheetHeader>

            <Tabs
              value={tab}
              onValueChange={setTab}
              className="flex-1 flex flex-col min-h-0"
              key={concept.id}
            >
              <TabsList className="mx-6 mt-4 grid grid-cols-3">
                <TabsTrigger value="learn">
                  <BookOpen className="h-3.5 w-3.5 mr-1.5" />
                  Learn
                </TabsTrigger>
                <TabsTrigger value="flashcards">
                  <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                  Flashcards
                </TabsTrigger>
                <TabsTrigger value="example">
                  <Calculator className="h-3.5 w-3.5 mr-1.5" />
                  Example
                </TabsTrigger>
              </TabsList>

              <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4">
                <TabsContent value="learn" className="mt-0 space-y-3">
                  <LearnPane concept={concept} courseId={courseId} />
                </TabsContent>
                <TabsContent value="flashcards" className="mt-0">
                  <FlashcardReview
                    courseId={courseId}
                    conceptId={concept.id}
                  />
                </TabsContent>
                <TabsContent value="example" className="mt-0">
                  <WorkedExample conceptId={concept.id} />
                </TabsContent>
              </div>
            </Tabs>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

// ── Learn pane (overview stub) ─────────────────────────────────────────

function LearnPane({ concept, courseId }: { concept: ConceptNode; courseId: string }) {
  const [loading, setLoading] = useState(false);
  const [lesson, setLesson] = useState<string | null>(null);

  async function fetchOverview() {
    setLoading(true);
    try {
      // Use the tutor endpoint for a grounded overview — avoids a whole
      // new API surface for what's effectively the same RAG call.
      const res = await fetch(
        `/api/student/tutor/${courseId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: `Give me a concise overview of ${concept.name}: what it is, why it matters, and one concrete example. 4 short paragraphs max.`,
            conceptId: concept.id,
          }),
        },
      ).catch(() => null);
      if (!res) throw new Error("Couldn't load overview");
      if (!res.ok) throw new Error("Couldn't load overview");
      const data = (await res.json()) as { answer: string };
      setLesson(data.answer);
    } catch {
      setLesson(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="rounded-lg border bg-card p-4">
        <p className="text-sm font-semibold mb-2">About this concept</p>
        <p className="text-sm text-muted-foreground leading-relaxed">
          {concept.name} is part of your course curriculum.
          {concept.hasMisconceptions
            ? " You've shown misconception signals on this — a quick overview will help reset your mental model."
            : " Use this panel to get a grounded overview, practice flashcards, or work through an example."}
        </p>
      </div>

      {!lesson ? (
        <Button
          onClick={fetchOverview}
          disabled={loading}
          variant="outline"
          className="w-full"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4 mr-2" />
          )}
          Generate an AI overview
        </Button>
      ) : (
        <div className="rounded-lg border bg-primary/5 p-4">
          <p className="text-[11px] uppercase tracking-wider text-primary font-semibold mb-2">
            Overview
          </p>
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{lesson}</p>
        </div>
      )}
    </div>
  );
}

function labelFor(state: string): string {
  switch (state) {
    case "mastered":
      return "Mastered";
    case "learning":
      return "Learning";
    case "needs_review":
      return "Needs review";
    case "overconfident":
      return "Check assumptions";
    case "locked":
      return "Locked";
    case "available":
    default:
      return "Ready to start";
  }
}
