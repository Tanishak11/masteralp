"use client";

import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { PracticeTest } from "@/components/features/study-plan/practice-test";
import { BossRound } from "@/components/features/study-plan/boss-round";
import { MicroLessonCard, MicroLessonGenerateButton } from "@/components/features/study-plan/micro-lesson-card";
import { CollapsibleSection } from "@/components/features/study-plan/collapsible-section";
import {
  BookOpen,
  Shield,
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
  sourceReferences: string[];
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
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center justify-center py-16">
          <BookOpen className="h-10 w-10 text-muted-foreground/40 mb-3" />
          <h3 className="text-base font-semibold">No practice available yet</h3>
          <p className="text-sm text-muted-foreground mt-1 max-w-md text-center">
            Complete an assessment to unlock personalized practice questions, mini-lessons, and challenge rounds.
          </p>
        </CardContent>
      </Card>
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
      {/* Quick micro-lesson suggestions */}
      {weakTopics.length > 0 && (
        <CollapsibleSection
          title="Quick Lessons"
          subtitle="Short focused lessons for your weak areas"
          icon={<Sparkles className="h-4 w-4 text-warning" />}
          count={weakTopics.length}
          defaultOpen
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {weakTopics.map(topic => (
              <Card key={`${topic.courseId}-${topic.topicName}`} className="group hover:border-primary/30 transition-colors">
                <CardContent className="py-3 flex items-center gap-3">
                  <div className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-lg shrink-0",
                    topic.masteryState === "UNSTABLE"
                      ? "bg-warning/10 dark:bg-amber-950/30"
                      : "bg-destructive/10 dark:bg-red-950/30"
                  )}>
                    <Zap className={cn(
                      "h-4 w-4",
                      topic.masteryState === "UNSTABLE" ? "text-warning" : "text-destructive"
                    )} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{topic.topicName}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs text-muted-foreground">
                        {topic.masteryState === "UNSTABLE" ? "Reinforce" : "Build foundations"}
                      </span>
                      <span className="text-xs text-muted-foreground flex items-center gap-0.5">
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
                </CardContent>
              </Card>
            ))}
          </div>
        </CollapsibleSection>
      )}

      {/* Generated micro lessons */}
      {Object.entries(microLessons).map(([courseId, lessons]) =>
        lessons.length > 0 ? (
          <CollapsibleSection
            key={courseId}
            title="Generated Lessons"
            icon={<GraduationCap className="h-4 w-4 text-primary" />}
            count={lessons.length}
            defaultOpen
          >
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
          </CollapsibleSection>
        ) : null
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
