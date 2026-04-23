"use client";

import { useState } from "react";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { PracticeTest } from "@/components/features/study-plan/practice-test";
import { BossRound } from "@/components/features/study-plan/boss-round";
import { MicroLessonCard, MicroLessonGenerateButton } from "@/components/features/study-plan/micro-lesson-card";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import {
  BookOpen,
  Sparkles,
  Zap,
  GraduationCap,
  Layers,
  Clock,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface MicroLessonData {
  id: string;
  title: string;
  hook: string;
  whyItMatters: string;
  teachingBeats: string[];
  analogy: string | null;
  commonMistake: string | null;
  recap: string;
  conceptCheck: { prompt: string; options: string[]; correctIndex: number; explanation: string } | null;
  // Legacy rows persisted plain title strings; newer rows store
  // { topic, snippet }. Accept both shapes to match MicroLessonCard.
  sourceReferences: Array<string | { topic: string; snippet: string }>;
  topicName: string;
  difficulty: string;
  lessonType: string;
}

export default function StudyPlanPracticePage() {
  const { data: smartView, isLoading } = useStudyPlan();
  const [microLessons, setMicroLessons] = useState<Record<string, MicroLessonData[]>>({});

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="space-y-2 mb-8">
          <Skeleton className="h-7 w-36" />
          <Skeleton className="h-4 w-96" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
        </div>
        <Skeleton className="h-48 rounded-xl" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }

  if (!smartView || smartView.plans.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Practice lab"
          description="Targeted exercises and AI mini-lessons for your weak topics."
        />
        <Card>
          <CardContent>
            <EmptyState
              icon={BookOpen}
              title="No practice available yet"
              description="Complete an assessment to unlock personalized practice questions, mini-lessons, and challenge rounds."
              action={{ label: "Browse assessments", href: "/student/assessments" }}
              bordered
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const { plans, topicMastery } = smartView;

  const weakTopics = (topicMastery ?? [])
    .filter(t => t.masteryState === "LEARNING" || t.masteryState === "UNSTABLE")
    .slice(0, 6);

  function handleMicroLessonGenerated(courseId: string, lesson: MicroLessonData) {
    setMicroLessons(prev => ({
      ...prev,
      [courseId]: [...(prev[courseId] ?? []), lesson],
    }));
  }

  return (
    <div className="space-y-6">
      <Link
        href="/student/study-plan"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        &larr; Back to Study Plan
      </Link>
      <PageHeader
        title="Practice lab"
        description="Targeted exercises and AI mini-lessons for your weak topics."
      />

      {/* Quick micro-lesson suggestions */}
      {weakTopics.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-warning/10">
                <Sparkles className="h-4 w-4 text-warning" />
              </div>
              <CardTitle className="font-semibold">Quick lessons</CardTitle>
              <span className="text-xs text-muted-foreground ml-auto">
                Short focused lessons for your weak areas
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {weakTopics.map(topic => (
                <div
                  key={`${topic.courseId}-${topic.topicName}`}
                  className="group flex items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/30"
                >
                  <div className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-lg shrink-0",
                    topic.masteryState === "UNSTABLE" ? "bg-warning/10" : "bg-destructive/10",
                  )}>
                    <Zap className={cn(
                      "h-4 w-4",
                      topic.masteryState === "UNSTABLE" ? "text-warning" : "text-destructive",
                    )} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{topic.topicName}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs text-muted-foreground">
                        {topic.masteryState === "UNSTABLE" ? "Reinforce" : "Build foundations"}
                      </span>
                      <span className="text-xs text-muted-foreground inline-flex items-center gap-0.5">
                        <Clock className="h-3 w-3" />
                        ~5 min
                      </span>
                    </div>
                  </div>
                  <MicroLessonGenerateButton
                    topicName={topic.topicName}
                    courseId={topic.courseId}
                    onGenerated={(lesson) => handleMicroLessonGenerated(topic.courseId, lesson)}
                  />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Generated micro lessons */}
      {Object.entries(microLessons).map(([courseId, lessons]) =>
        lessons.length > 0 ? (
          <Card key={courseId}>
            <CardHeader>
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10">
                  <GraduationCap className="h-4 w-4 text-primary" />
                </div>
                <CardTitle className="font-semibold">Generated lessons</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {lessons.map((lesson) => (
                  <MicroLessonCard
                    key={lesson.id}
                    lesson={lesson}
                    onReaction={(id, reaction) => {
                      fetch("/api/student/micro-lessons", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ lessonId: id, reaction }),
                      }).catch(() => {});
                    }}
                    onAction={(id, action) => {
                      fetch("/api/student/micro-lessons", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ lessonId: id, action }),
                      }).catch(() => {});
                    }}
                    onGenerateAnother={(topicName) =>
                      fetch("/api/student/micro-lessons", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ courseId, topicName }),
                      })
                        .then((r) => r.json())
                        .then((data) => {
                          if (data.content) {
                            handleMicroLessonGenerated(courseId, {
                              id: data.lesson.id,
                              ...data.content,
                              topicName,
                            });
                          }
                        })
                        .catch(() => {})
                    }
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null,
      )}

      {/* Practice tests & boss rounds per course */}
      {plans.map(plan => {
        const assessmentCtx = plan.assessmentContext as { assessmentId?: string; retakeEligible?: boolean } | null;

        return (
          <div key={plan.id} className="space-y-4">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" />
              <h3 className="text-sm font-semibold">{plan.course.code} · {plan.course.title}</h3>
            </div>

            {assessmentCtx?.retakeEligible && (
              <BossRound
                courseId={plan.course.id}
                courseName={`${plan.course.code} · ${plan.course.title}`}
                assessmentId={assessmentCtx.assessmentId}
              />
            )}

            <PracticeTest
              courseId={plan.course.id}
              courseName={`${plan.course.code} · ${plan.course.title}`}
            />
          </div>
        );
      })}
    </div>
  );
}
