"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { MicroLessonCard, MicroLessonGenerateButton, type MicroLessonData } from "@/components/features/study-plan/micro-lesson-card";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { useStudyPlan } from "@/hooks/use-study-plan";
import { useStartSession } from "@/hooks/use-session";
import type { SmartMission } from "@/lib/services/study-plan-intelligence";
import { toast } from "sonner";
import {
  AlertTriangle, Target, Sparkles, Zap, ChevronDown, CheckCircle2,
  Clock, ArrowRight, Play, BookOpen, Loader2, RefreshCcw, XCircle, Rocket,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";

interface PracticeQ {
  type: string; prompt: string; options?: string[]; correctIndex?: number;
  correctAnswer?: string; explanation: string; topic: string; difficulty: string;
}

export default function StudyPlanFocusPage() {
  const { data: smartView, isLoading, refresh } = useStudyPlan();
  const searchParams = useSearchParams();
  const router = useRouter();
  const highlightId = searchParams.get("highlight");
  const [courseFilter, setCourseFilter] = useState<string | null>(null);
  const missionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (highlightId && missionRefs.current[highlightId]) {
      setTimeout(() => { missionRefs.current[highlightId]?.scrollIntoView({ behavior: "smooth", block: "center" }); }, 200);
    }
  }, [highlightId]);

  const handleItemComplete = useCallback(async (missionId: string, itemId: string) => {
    const res = await fetch(`/api/student/missions/${missionId}/items/${itemId}`, { method: "PATCH" });
    if (res.ok) { toast.success("Step completed!"); refresh(); }
    else { toast.error("Failed to complete step"); }
  }, [refresh]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-4 gap-3">{[0,1,2,3].map(i => <Skeleton key={i} className="h-20 rounded-2xl" />)}</div>
        {[0,1,2].map(i => <Skeleton key={i} className="h-20 rounded-2xl" />)}
      </div>
    );
  }

  if (!smartView || smartView.plans.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="Focus areas" description="Your personalized learning missions" />
        <EmptyState icon={Target} title="No focus areas yet" description="Complete an assessment or upload materials to get started." action={{ label: "Browse assessments", href: "/student/assessments" }} bordered />
      </div>
    );
  }

  const { plans } = smartView;
  const filteredPlans = courseFilter ? plans.filter(p => p.course.id === courseFilter) : plans;
  const urgencyRank: Record<string, number> = { critical: 0, important: 1, recommended: 2 };
  const allMissions: Array<SmartMission & { courseId: string; courseCode: string }> = filteredPlans.flatMap(p =>
    p.missions.map(m => ({ ...m, courseId: p.course.id, courseCode: p.course.code }))
  );
  const incomplete = allMissions.filter(m => m.status !== "COMPLETED");
  const completed = allMissions.filter(m => m.status === "COMPLETED");
  const sorted = [...incomplete].sort((a, b) => {
    const au = urgencyRank[a.urgency ?? "recommended"] ?? 2;
    const bu = urgencyRank[b.urgency ?? "recommended"] ?? 2;
    return au !== bu ? au - bu : b.priority - a.priority;
  });

  const criticalCount = sorted.filter(m => m.urgency === "critical").length;
  const importantCount = sorted.filter(m => m.urgency === "important").length;
  const totalMinutes = sorted.reduce((s, m) => s + (m.estimatedMinutes ?? 0), 0);

  return (
    <div className="space-y-8">
      <Link
        href="/student/study-plan"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        &larr; Back to Study Plan
      </Link>
      <PageHeader title="Focus areas" description="Your missions ranked by importance — start from the top" />

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <QuickStat icon={<Zap className="h-4 w-4 text-red-500" />} value={criticalCount} label="Critical" bg="bg-red-500/8" />
        <QuickStat icon={<Target className="h-4 w-4 text-amber-500" />} value={importantCount} label="Important" bg="bg-amber-500/8" />
        <QuickStat icon={<CheckCircle2 className="h-4 w-4 text-emerald-500" />} value={completed.length} label="Done" bg="bg-emerald-500/8" />
        <QuickStat icon={<Clock className="h-4 w-4 text-primary" />} value={`${totalMinutes}m`} label="Left" bg="bg-primary/10" />
      </div>

      {/* Course filter */}
      {plans.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button onClick={() => setCourseFilter(null)} className={cn("masteralp-chip", !courseFilter && "bg-primary text-primary-foreground border-primary/30")}>All courses</button>
          {plans.map(p => (
            <button key={p.course.id} onClick={() => setCourseFilter(courseFilter === p.course.id ? null : p.course.id)}
              className={cn("masteralp-chip", courseFilter === p.course.id && "bg-primary text-primary-foreground border-primary/30")}>{p.course.code}</button>
          ))}
        </div>
      )}

      {/* Missions */}
      {sorted.length > 0 ? (
        <div className="space-y-3">
          {sorted.map((mission, i) => (
            <motion.div key={mission.id}
              ref={(el) => { if (missionRefs.current) missionRefs.current[mission.id] = el; }}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: Math.min(i * 0.03, 0.25) }}
              className={cn(highlightId === mission.id && "ring-2 ring-primary/30 rounded-2xl")}>
              <MissionRow mission={mission} courseId={mission.courseId} courseCode={mission.courseCode} onItemComplete={handleItemComplete} />
            </motion.div>
          ))}
        </div>
      ) : (
        <div className="masteralp-card p-10 text-center">
          <CheckCircle2 className="h-12 w-12 text-success mx-auto mb-4" />
          <h3 className="text-xl font-bold text-success">All caught up!</h3>
          <p className="text-sm text-muted-foreground mt-2 max-w-sm mx-auto">No pending missions. Take a practice test to stay sharp.</p>
          <Button asChild className="mt-5 rounded-xl"><Link href="/student/study-plan/practice">Practice lab <ArrowRight className="ml-1.5 h-3.5 w-3.5" /></Link></Button>
        </div>
      )}

      {completed.length > 0 && <CompletedToggle missions={completed} />}
    </div>
  );
}

/* ── Quick Stat ─── */
function QuickStat({ icon, value, label, bg }: { icon: React.ReactNode; value: number | string; label: string; bg: string }) {
  return (
    <div className="masteralp-stat flex items-center gap-3">
      <div className={cn("flex h-10 w-10 items-center justify-center rounded-2xl shrink-0", bg)}>{icon}</div>
      <div><p className="text-xl font-black leading-none tabular-nums">{value}</p><p className="text-xs text-muted-foreground font-semibold mt-0.5">{label}</p></div>
    </div>
  );
}

/* ═════════════════════════════════════════════════════════════════
   MISSION ROW — the core expandable card
   ═════════════════════════════════════════════════════════════════ */

function MissionRow({ mission, courseId, courseCode, onItemComplete }: {
  mission: SmartMission; courseId: string; courseCode: string;
  onItemComplete: (missionId: string, itemId: string) => Promise<void>;
}) {
  const router = useRouter();
  const startSessionMutation = useStartSession();
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<"steps" | "learn" | "practice">("steps");
  const [loadingExplanation, setLoadingExplanation] = useState(false);
  const [explanation, setExplanation] = useState<string | null>(mission.explanation ?? null);
  const [loadingPractice, setLoadingPractice] = useState(false);
  const [practiceQs, setPracticeQs] = useState<PracticeQ[]>((mission.practiceQuestions as PracticeQ[] | null) ?? []);
  const [practiceIdx, setPracticeIdx] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [showAnswer, setShowAnswer] = useState(false);
  const [score, setScore] = useState(0);
  const [microLesson, setMicroLesson] = useState<MicroLessonData | null>(null);
  const [loadingItem, setLoadingItem] = useState<string | null>(null);

  const topicClean = mission.title.replace(/^(Fix|Practice|Learn|Retake Prep):\s*/i, "");

  const cfg = {
    MISCONCEPTION_CORRECTION: { icon: Zap, color: "text-amber-600 dark:text-amber-400", bg: "bg-amber-500/8", border: "border-l-amber-500", label: "Fix misconception", gradient: "from-amber-500/5 to-transparent" },
    PRACTICE_DRILL: { icon: Target, color: "text-primary", bg: "bg-primary/8", border: "border-l-primary", label: "Practice", gradient: "from-primary/5 to-transparent" },
    GAP_FILL: { icon: Sparkles, color: "text-amber-600 dark:text-amber-400", bg: "bg-amber-500/8", border: "border-l-amber-500", label: "Knowledge gap", gradient: "from-amber-500/5 to-transparent" },
  }[mission.type] ?? { icon: BookOpen, color: "text-muted-foreground", bg: "bg-muted", border: "border-l-muted-foreground/40", label: "Review", gradient: "from-muted/5 to-transparent" };
  const Icon = cfg.icon;

  const completedItems = mission.items.filter(i => i.isCompleted).length;
  const totalItems = mission.items.length;
  const pct = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0;

  async function handleCheckItem(itemId: string) {
    setLoadingItem(itemId);
    try { await onItemComplete(mission.id, itemId); } finally { setLoadingItem(null); }
  }

  async function fetchExplanation() {
    setLoadingExplanation(true);
    try {
      const res = await fetch("/api/study-plans/explain", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topicName: topicClean, courseId }) });
      if (res.ok) { const d = await res.json(); setExplanation(d.explanation); }
    } catch {} finally { setLoadingExplanation(false); }
  }

  async function fetchPractice() {
    setLoadingPractice(true);
    try {
      const res = await fetch("/api/study-plans/practice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topicName: topicClean, courseId, count: 3 }) });
      if (res.ok) { const d = await res.json(); setPracticeQs(d.questions); setPracticeIdx(0); setSelectedAnswer(null); setShowAnswer(false); setScore(0); }
    } catch {} finally { setLoadingPractice(false); }
  }

  function answerPractice(idx: number) {
    if (showAnswer) return;
    setSelectedAnswer(idx);
    setShowAnswer(true);
    const q = practiceQs[practiceIdx];
    if (q?.correctIndex === idx) setScore(s => s + 1);
  }

  function nextQuestion() {
    if (practiceIdx + 1 >= practiceQs.length) return;
    setPracticeIdx(i => i + 1);
    setSelectedAnswer(null);
    setShowAnswer(false);
  }

  const currentQ = practiceQs[practiceIdx];
  const isDone = practiceIdx >= practiceQs.length - 1 && showAnswer;

  return (
    <div className={cn("masteralp-card overflow-hidden border-l-4 transition-all", cfg.border, expanded && "shadow-md")}>
      {/* Header row */}
      <button onClick={() => setExpanded(!expanded)} className="flex items-center gap-4 w-full p-4 sm:p-5 text-left hover:bg-muted/15 transition-colors">
        <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl", cfg.bg)}>
          <Icon className={cn("h-5 w-5", cfg.color)} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
            <span className={cn("text-xs font-bold uppercase tracking-[0.1em]", cfg.color)}>{cfg.label}</span>
            {mission.urgency === "critical" && <span className="text-xs font-medium text-amber-600 bg-amber-500/10 px-2 py-0.5 rounded-md">Priority</span>}
            {mission.urgency === "important" && <span className="text-xs font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded-md">Important</span>}
            <span className="text-xs text-muted-foreground/40 font-medium">{courseCode}</span>
          </div>
          <h3 className="text-base font-bold leading-snug line-clamp-1">{mission.title}</h3>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          {totalItems > 0 && (
            <div className="hidden sm:flex items-center gap-2">
              <div className="h-2 w-20 rounded-full bg-muted overflow-hidden">
                <div className="h-full bg-primary rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
              </div>
              <span className="text-xs text-muted-foreground tabular-nums font-semibold w-8">{pct}%</span>
            </div>
          )}
          {mission.estimatedMinutes && <span className="text-[11px] text-muted-foreground font-medium hidden sm:block">{mission.estimatedMinutes}m</span>}
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground/30 transition-transform duration-200", expanded && "rotate-180")} />
        </div>
      </button>

      {/* Expanded content */}
      <AnimatePresence>
        {expanded && (
          <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
            <div className={cn("border-t border-border/30 bg-gradient-to-b", cfg.gradient)}>
              {/* Why this matters + Start Session CTA */}
              <div className="px-5 pt-4 pb-2 flex items-start gap-3">
                {(mission.whyShown || mission.rationale) && (
                  <p className="text-sm text-muted-foreground leading-relaxed flex-1">{mission.whyShown || mission.rationale}</p>
                )}
                <Button
                  size="sm"
                  className="shrink-0 gap-1.5 rounded-xl"
                  disabled={startSessionMutation.isPending}
                  onClick={async () => {
                    try {
                      const state = await startSessionMutation.mutateAsync({
                        topicName: topicClean,
                        courseId,
                        missionId: mission.id,
                      });
                      router.push(`/student/study-plan/session/${state.id}`);
                    } catch {
                      toast.error("Failed to start session");
                    }
                  }}
                >
                  {startSessionMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Rocket className="h-3.5 w-3.5" />
                  )}
                  Start Session
                </Button>
              </div>

              {/* Tab bar */}
              <div className="px-5 pt-2 pb-0">
                <div className="flex gap-1 p-1 rounded-xl bg-muted/30 border border-border/30 w-fit">
                  {[
                    { id: "steps" as const, label: "Steps", icon: CheckCircle2, count: totalItems > 0 ? `${completedItems}/${totalItems}` : undefined },
                    { id: "learn" as const, label: "Quick Learn", icon: Sparkles },
                    { id: "practice" as const, label: "Practice", icon: Play, count: practiceQs.length > 0 ? `${practiceQs.length}` : undefined },
                  ].map(tab => (
                    <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                      className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-all",
                        activeTab === tab.id ? "bg-card text-foreground shadow-sm border border-border/50" : "text-muted-foreground hover:text-foreground"
                      )}>
                      <tab.icon className="h-3 w-3" />
                      {tab.label}
                      {tab.count && <span className="text-xs bg-muted/50 px-1.5 py-0 rounded-full tabular-nums">{tab.count}</span>}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tab content */}
              <div className="px-5 py-4">
                {/* STEPS TAB */}
                {activeTab === "steps" && (
                  <div className="space-y-1.5">
                    {mission.items.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-2">No steps defined — try Quick Learn or Practice instead.</p>
                    ) : mission.items.map(item => (
                      <label key={item.id} className={cn(
                        "flex items-center gap-3 rounded-xl px-3 py-2.5 transition-all cursor-pointer group",
                        item.isCompleted ? "bg-success/5" : "hover:bg-muted/30"
                      )}>
                        <button
                          onClick={() => handleCheckItem(item.id)}
                          disabled={loadingItem === item.id}
                          className={cn(
                            "flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-all",
                            item.isCompleted ? "bg-success border-success text-white" : "border-border group-hover:border-primary/40"
                          )}>
                          {loadingItem === item.id ? <Loader2 className="h-3 w-3 animate-spin" /> : item.isCompleted ? <CheckCircle2 className="h-3 w-3" /> : null}
                        </button>
                        <span className={cn("text-sm", item.isCompleted && "line-through text-muted-foreground")}>{item.title}</span>
                      </label>
                    ))}
                  </div>
                )}

                {/* LEARN TAB */}
                {activeTab === "learn" && (
                  <div className="space-y-4">
                    {microLesson ? (
                      <MicroLessonCard lesson={microLesson} onGenerateAnother={() => setMicroLesson(null)} />
                    ) : explanation ? (
                      <div className="space-y-3">
                        <div className="rounded-xl bg-card border border-border/50 p-4 text-sm leading-relaxed whitespace-pre-wrap">{explanation}</div>
                        <div className="flex gap-2">
                          <Button variant="outline" size="sm" onClick={fetchExplanation} className="gap-1.5 rounded-xl text-xs">
                            <RefreshCcw className="h-3 w-3" /> Regenerate
                          </Button>
                          <MicroLessonGenerateButton topicName={topicClean} courseId={courseId} onGenerated={(l) => setMicroLesson(l)} className="rounded-xl" />
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-6">
                        <Sparkles className="h-8 w-8 text-amber-500/40 mx-auto mb-3" />
                        <p className="text-sm font-semibold mb-1">Learn about this topic</p>
                        <p className="text-xs text-muted-foreground mb-4 max-w-xs mx-auto">Get an AI-generated explanation or interactive micro-lesson</p>
                        <div className="flex justify-center gap-2">
                          <Button size="sm" onClick={fetchExplanation} disabled={loadingExplanation} className="gap-1.5 rounded-xl">
                            {loadingExplanation ? <Loader2 className="h-3 w-3 animate-spin" /> : <BookOpen className="h-3 w-3" />}
                            {loadingExplanation ? "Generating..." : "Explain this"}
                          </Button>
                          <MicroLessonGenerateButton topicName={topicClean} courseId={courseId} onGenerated={(l) => setMicroLesson(l)} className="rounded-xl" />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* PRACTICE TAB */}
                {activeTab === "practice" && (
                  <div className="space-y-4">
                    {practiceQs.length === 0 ? (
                      <div className="text-center py-6">
                        <Play className="h-8 w-8 text-primary/40 mx-auto mb-3" />
                        <p className="text-sm font-semibold mb-1">Practice questions</p>
                        <p className="text-xs text-muted-foreground mb-4 max-w-xs mx-auto">Generate practice questions to test your understanding</p>
                        <Button size="sm" onClick={fetchPractice} disabled={loadingPractice} className="gap-1.5 rounded-xl">
                          {loadingPractice ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                          {loadingPractice ? "Generating..." : "Generate 3 questions"}
                        </Button>
                      </div>
                    ) : isDone ? (
                      <div className="text-center py-6">
                        <p className="text-4xl font-black mb-2">{score}/{practiceQs.length}</p>
                        <p className="text-sm text-muted-foreground mb-4">
                          {score === practiceQs.length ? "Perfect! You've mastered this." : score >= practiceQs.length / 2 ? "Good progress — keep reviewing." : "Review the explanation and try again."}
                        </p>
                        <div className="flex justify-center gap-2">
                          <Button variant="outline" size="sm" className="rounded-xl" onClick={() => { setPracticeIdx(0); setSelectedAnswer(null); setShowAnswer(false); setScore(0); }}>Try again</Button>
                          <Button variant="outline" size="sm" className="rounded-xl gap-1.5" onClick={fetchPractice}><RefreshCcw className="h-3 w-3" />New questions</Button>
                        </div>
                      </div>
                    ) : currentQ ? (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span className="font-semibold">Question {practiceIdx + 1} of {practiceQs.length}</span>
                          <span className="tabular-nums">{score} correct</span>
                        </div>
                        <p className="text-sm font-semibold leading-relaxed">{currentQ.prompt}</p>
                        {currentQ.options && (
                          <div className="space-y-2">
                            {currentQ.options.map((opt, oi) => {
                              const isSelected = selectedAnswer === oi;
                              const isCorrect = currentQ.correctIndex === oi;
                              return (
                                <button key={oi} onClick={() => answerPractice(oi)} disabled={showAnswer}
                                  className={cn(
                                    "flex items-center gap-3 w-full rounded-xl border p-3 text-left text-sm transition-all",
                                    !showAnswer && "hover:border-primary/30 hover:bg-primary/3",
                                    showAnswer && isCorrect && "border-success/40 bg-success/5",
                                    showAnswer && isSelected && !isCorrect && "border-destructive/40 bg-destructive/5",
                                    !showAnswer && "border-border"
                                  )}>
                                  <span className={cn(
                                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold border",
                                    showAnswer && isCorrect ? "bg-success text-white border-success" : showAnswer && isSelected ? "bg-destructive text-white border-destructive" : "border-border bg-muted/30"
                                  )}>
                                    {showAnswer && isCorrect ? <CheckCircle2 className="h-3.5 w-3.5" /> : showAnswer && isSelected ? <XCircle className="h-3.5 w-3.5" /> : String.fromCharCode(65 + oi)}
                                  </span>
                                  <span>{opt}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {showAnswer && currentQ.explanation && (
                          <div className="rounded-xl bg-muted/30 border border-border/30 p-3 text-sm text-muted-foreground">{currentQ.explanation}</div>
                        )}
                        {showAnswer && !isDone && (
                          <Button size="sm" onClick={nextQuestion} className="gap-1.5 rounded-xl">Next question <ArrowRight className="h-3 w-3" /></Button>
                        )}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ── Completed Toggle ─── */
function CompletedToggle({ missions }: { missions: SmartMission[] }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pt-2">
      <button onClick={() => setShow(!show)} className="flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors">
        <ChevronDown className={cn("h-4 w-4 transition-transform", show && "rotate-180")} />
        <CheckCircle2 className="h-4 w-4 text-success" /> {missions.length} completed
      </button>
      <AnimatePresence>
        {show && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
            <div className="space-y-1.5 pt-3">
              {missions.map(m => (
                <div key={m.id} className="flex items-center gap-3 rounded-xl border border-border/30 p-3 opacity-50">
                  <CheckCircle2 className="h-4 w-4 text-success shrink-0" />
                  <span className="text-sm line-through text-muted-foreground truncate">{m.title}</span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
