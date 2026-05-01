"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  BookOpen,
  ChevronDown,
  Lightbulb,
  AlertTriangle,
  GraduationCap,
  ArrowRight,
  Eye,
  PenLine,
  Brain,
  Loader2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { TeachContent, LearnContent, ExplainResponse, MaterialAnchorPublic } from "@/lib/types/session";

/** Safely render a worked example value that might be a string or an object. */
function renderWorkedExample(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const parts: string[] = [];
    if (obj.problem) parts.push(String(obj.problem));
    if (Array.isArray(obj.steps)) {
      parts.push(...obj.steps.map(String));
    }
    if (Array.isArray(obj.blanks)) {
      parts.push("\nFill in the blanks:");
      parts.push(...obj.blanks.map(String));
    }
    return parts.join("\n\n");
  }
  return "";
}

interface TeachPhaseProps {
  content: TeachContent | LearnContent;
  topicName: string;
  onReady: () => void;
  onExplainSimpler: () => Promise<ExplainResponse>;
  onShowFromNotes: () => Promise<ExplainResponse>;
  isAdvancing: boolean;
}

type WorkedExampleStep = "observe" | "fill_in" | "solve";

const STEP_CONFIG: Record<WorkedExampleStep, { label: string; icon: LucideIcon; description: string }> = {
  observe: { label: "Observe", icon: Eye, description: "Watch the full solution" },
  fill_in: { label: "Fill in", icon: PenLine, description: "Complete the missing steps" },
  solve: { label: "Solve", icon: Brain, description: "Try it independently" },
};

export function TeachPhase({ content, topicName, onReady, onExplainSimpler, onShowFromNotes, isAdvancing }: TeachPhaseProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ concept: true });
  const [simplerExplanation, setSimplerExplanation] = useState<string>();
  const [notesAnchors, setNotesAnchors] = useState<MaterialAnchorPublic[]>([]);
  const [loadingSimpler, setLoadingSimpler] = useState(false);
  const [loadingNotes, setLoadingNotes] = useState(false);

  const isTeachContent = "workedExampleFull" in content;
  const teachContent = isTeachContent ? (content as TeachContent) : null;
  const [workedStep, setWorkedStep] = useState<WorkedExampleStep>("observe");

  const toggle = (key: string) => setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleSimpler = async () => {
    setLoadingSimpler(true);
    try {
      const res = await onExplainSimpler();
      setSimplerExplanation(res.explanation);
    } finally {
      setLoadingSimpler(false);
    }
  };

  const handleNotes = async () => {
    setLoadingNotes(true);
    try {
      const res = await onShowFromNotes();
      setNotesAnchors(res.materialAnchors ?? res.anchors ?? []);
    } finally {
      setLoadingNotes(false);
    }
  };

  const sections = [
    { key: "concept", title: "The Concept", icon: BookOpen, content: content.simple, color: "text-primary" },
    { key: "deeper", title: "Going Deeper", icon: GraduationCap, content: content.deeper, color: "text-muted-foreground" },
    { key: "why", title: "Why This Matters", icon: Lightbulb, content: content.whyItMatters, color: "text-muted-foreground" },
    { key: "mistake", title: "Common Mistake", icon: AlertTriangle, content: content.commonMistake, color: "text-amber-600 dark:text-amber-400" },
  ].filter((s) => s.content);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4"
    >
      {/* Concept sections */}
      {sections.map((section) => (
        <div key={section.key} className="rounded-lg border border-border/40 bg-card overflow-hidden">
          <button
            onClick={() => toggle(section.key)}
            className="flex w-full items-center gap-3 p-4 text-left hover:bg-muted/50 transition-colors"
          >
            <section.icon className={cn("h-4 w-4 shrink-0", section.color)} />
            <span className="font-medium text-sm flex-1">{section.title}</span>
            <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", expanded[section.key] && "rotate-180")} />
          </button>
          <AnimatePresence>
            {expanded[section.key] && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                <div className="px-4 pb-4">
                  <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">{section.content}</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}

      {/* Worked Example Stepper */}
      {teachContent?.workedExampleFull && (
        <div className="rounded-lg border border-border/40 bg-card p-5 space-y-4">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-primary" />
            <h4 className="font-medium text-sm">Worked Example</h4>
          </div>

          {/* Step tabs */}
          <div className="flex gap-0.5 rounded-lg border border-border/40 bg-muted/30 p-0.5">
            {(["observe", "fill_in", "solve"] as WorkedExampleStep[]).map((step) => {
              const config = STEP_CONFIG[step];
              const StepIcon = config.icon;
              return (
                <button
                  key={step}
                  onClick={() => setWorkedStep(step)}
                  className={cn(
                    "flex-1 flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-all",
                    workedStep === step
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <StepIcon className="h-3.5 w-3.5" />
                  {config.label}
                </button>
              );
            })}
          </div>

          {/* Step content */}
          <AnimatePresence mode="wait">
            <motion.div
              key={workedStep}
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.15 }}
              className="rounded-lg bg-muted/30 p-4"
            >
              <p className="text-xs text-muted-foreground mb-2">{STEP_CONFIG[workedStep].description}</p>
              <div className="text-sm leading-relaxed whitespace-pre-wrap">
                {workedStep === "observe" && renderWorkedExample(teachContent.workedExampleFull)}
                {workedStep === "fill_in" && renderWorkedExample(teachContent.workedExamplePartial)}
                {workedStep === "solve" && renderWorkedExample(teachContent.workedExampleIndependent)}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      )}

      {/* Material anchors */}
      {content.materialAnchors && content.materialAnchors.length > 0 && (
        <div className="rounded-lg border border-border/40 bg-card p-5 space-y-2">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">From your course materials</p>
          {content.materialAnchors.map((anchor, i) => (
            <div key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
              <BookOpen className="h-3 w-3 mt-0.5 shrink-0" />
              <span>
                <span className="font-medium text-foreground">{anchor.materialTitle}</span>
                {anchor.sectionTitle && <> — {anchor.sectionTitle}</>}
                {anchor.pageNumber && <> (p.{anchor.pageNumber})</>}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Simpler explanation / notes */}
      {simplerExplanation && (
        <div className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/30 p-4">
          <p className="text-xs font-medium text-sky-600 dark:text-sky-400 mb-1">Simpler explanation</p>
          <p className="text-sm text-sky-800 dark:text-sky-200 leading-relaxed">{simplerExplanation}</p>
        </div>
      )}

      {notesAnchors.length > 0 && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 p-4 space-y-2">
          <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">From your notes</p>
          {notesAnchors.map((a, i) => (
            <div key={i} className="text-sm text-emerald-800 dark:text-emerald-200">
              <span className="font-medium">{a.materialTitle}</span>
              {a.snippet && <p className="text-xs mt-1 opacity-80">{a.snippet}</p>}
            </div>
          ))}
        </div>
      )}

      {/* Action buttons */}
      <div className="flex flex-col gap-2 pt-2">
        <Button onClick={onReady} disabled={isAdvancing} className="w-full" size="lg">
          {isAdvancing ? (
            <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Preparing practice...</>
          ) : (
            <>I&apos;m ready — test my understanding <ArrowRight className="h-4 w-4 ml-2" /></>
          )}
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={handleSimpler} disabled={loadingSimpler} className="flex-1 text-xs">
            {loadingSimpler ? <Loader2 className="h-3 w-3 animate-spin" /> : "Explain simpler"}
          </Button>
          <Button variant="outline" size="sm" onClick={handleNotes} disabled={loadingNotes} className="flex-1 text-xs">
            {loadingNotes ? <Loader2 className="h-3 w-3 animate-spin" /> : "Show from my notes"}
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
