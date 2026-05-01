"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import {
  BookOpen,
  ChevronDown,
  Lightbulb,
  AlertTriangle,
  FileText,
  Sparkles,
  ArrowRight,
  Loader2,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { LearnContent, MaterialAnchorPublic, ExplainResponse } from "@/lib/types/session";

interface LearnPhaseProps {
  content: LearnContent;
  topicName: string;
  onReady: () => void;
  onExplainSimpler: () => Promise<ExplainResponse>;
  onShowFromNotes: () => Promise<ExplainResponse>;
  isAdvancing: boolean;
}

function CollapsibleSection({
  title,
  icon: Icon,
  children,
  defaultOpen = false,
}: {
  title: string;
  icon: LucideIcon;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-border/60 bg-card">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 px-5 py-4 text-left"
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <Icon className="h-4 w-4 text-primary" />
        </div>
        <span className="flex-1 text-sm font-semibold">{title}</span>
        <ChevronDown
          className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")}
        />
      </button>
      {open && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          className="border-t px-5 py-4"
        >
          <div className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed">
            {children}
          </div>
        </motion.div>
      )}
    </div>
  );
}

function MaterialAnchorCard({ anchor }: { anchor: MaterialAnchorPublic }) {
  return (
    <div className="rounded-lg border border-border/60 bg-muted/30 px-4 py-3">
      <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
        <FileText className="h-3 w-3" />
        <span className="font-medium">{anchor.materialTitle}</span>
        {anchor.sectionTitle && <span>· {anchor.sectionTitle}</span>}
        {anchor.pageNumber && <span>· p.{anchor.pageNumber}</span>}
      </div>
      <p className="text-sm text-foreground/80">{anchor.snippet}</p>
    </div>
  );
}

export function LearnPhase({
  content,
  topicName,
  onReady,
  onExplainSimpler,
  onShowFromNotes,
  isAdvancing,
}: LearnPhaseProps) {
  const [simplerExplanation, setSimplerExplanation] = useState<string | null>(null);
  const [notesAnchors, setNotesAnchors] = useState<MaterialAnchorPublic[] | null>(null);
  const [loadingSimpler, setLoadingSimpler] = useState(false);
  const [loadingNotes, setLoadingNotes] = useState(false);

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

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto max-w-2xl space-y-4 px-4 py-6 sm:px-6"
    >
      {/* Header */}
      <div className="text-center space-y-2 mb-6">
        <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
          <BookOpen className="h-3.5 w-3.5" />
          Learn Phase
        </div>
        <h2 className="text-2xl font-bold">{topicName}</h2>
      </div>

      {/* Sections */}
      <CollapsibleSection title="The Concept" icon={BookOpen} defaultOpen>
        <p>{content.simple}</p>
      </CollapsibleSection>

      {content.deeper && (
        <CollapsibleSection title="Going Deeper" icon={Lightbulb}>
          <p>{content.deeper}</p>
        </CollapsibleSection>
      )}

      {content.whyItMatters && (
        <CollapsibleSection title="Why This Matters" icon={Sparkles}>
          <p>{content.whyItMatters}</p>
        </CollapsibleSection>
      )}

      {content.commonMistake && (
        <CollapsibleSection title="Common Mistakes" icon={AlertTriangle}>
          <p>{content.commonMistake}</p>
        </CollapsibleSection>
      )}

      {/* Simpler explanation result */}
      {simplerExplanation && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border-2 border-primary/20 bg-primary/5 px-5 py-4"
        >
          <p className="text-xs font-semibold text-primary mb-2">Simplified</p>
          <p className="text-sm">{simplerExplanation}</p>
        </motion.div>
      )}

      {/* Material notes result */}
      {notesAnchors && notesAnchors.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-2"
        >
          <p className="text-xs font-semibold text-muted-foreground">From your course materials</p>
          {notesAnchors.map((anchor, i) => (
            <MaterialAnchorCard key={i} anchor={anchor} />
          ))}
        </motion.div>
      )}

      {/* Action buttons */}
      <div className="flex flex-wrap items-center gap-2 pt-2">
        <Button
          variant="outline"
          size="sm"
          onClick={handleSimpler}
          disabled={loadingSimpler}
          className="gap-1.5"
        >
          {loadingSimpler ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lightbulb className="h-3.5 w-3.5" />}
          Explain simpler
        </Button>
        {content.materialAnchors && content.materialAnchors.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleNotes}
            disabled={loadingNotes}
            className="gap-1.5"
          >
            {loadingNotes ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
            Show from my notes
          </Button>
        )}
      </div>

      {/* Ready CTA */}
      <div className="pt-4">
        <Button
          size="lg"
          onClick={onReady}
          disabled={isAdvancing}
          className="w-full gap-2 rounded-xl bg-gradient-to-r from-primary to-primary/80 text-base font-semibold shadow-lg"
        >
          {isAdvancing ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <>
              I&apos;m ready — test my understanding
              <ArrowRight className="h-5 w-5" />
            </>
          )}
        </Button>
      </div>
    </motion.div>
  );
}
