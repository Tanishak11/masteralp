"use client";

import { useState } from "react";
import { ScrollText, HelpCircle, ChevronDown, ChevronUp, RotateCcw } from "lucide-react";
import {
  GuideView,
  serializeToMarkdown,
  type Guide,
} from "@/components/features/tutor/modes/GuideMode";
import { QuizPlayer, type Question } from "@/components/features/tutor/modes/QuizMode";

/**
 * An artifact emitted by the master tutor's create_study_guide /
 * create_quiz tools. Stored on the assistant TutorMessage so it
 * rehydrates as the same card after reload.
 *
 * `payload` is the full Guide / Quiz JSON returned by the underlying
 * service — we cast based on `kind`.
 */
export type ChatArtifact =
  | { kind: "guide"; id: string; title: string; preview: string; payload: Guide }
  | {
      kind: "quiz";
      id: string;
      title: string;
      preview: string;
      payload: { conceptId: string; conceptName: string; questions: Question[] };
    };

/**
 * Inline artifact card rendered inside an assistant chat bubble.
 *
 * Collapsed: title + preview + "Open full guide" / "Start quiz" button.
 * Expanded: the existing GuideView (for guides) or QuizPlayer (for quizzes)
 * embedded so the student doesn't have to leave the chat.
 *
 * We deliberately keep these inside the bubble — clicking through to a
 * separate route would scatter the student's chat thread across surfaces.
 */
export function ArtifactCard({
  artifact,
  courseId,
}: {
  artifact: ChatArtifact;
  courseId: string;
}) {
  const [expanded, setExpanded] = useState(false);

  if (artifact.kind === "guide") {
    return (
      <div className="mt-3 rounded-xl border border-border bg-card/60 p-3">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-pill bg-accent text-accent-foreground shrink-0">
            <ScrollText className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-foreground">{artifact.title}</p>
            <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
              {artifact.preview}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1 text-xs font-semibold text-background hover:opacity-90"
              >
                {expanded ? (
                  <>
                    <ChevronUp className="h-3 w-3" /> Collapse
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3 w-3" /> Open full guide
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => downloadGuide(artifact.payload)}
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium text-foreground hover:bg-muted/40"
              >
                Download .md
              </button>
            </div>
          </div>
        </div>
        {expanded ? (
          <div className="mt-4 border-t border-border/60 pt-4">
            <GuideView guide={artifact.payload} courseId={courseId} />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <QuizArtifact artifact={artifact} />
  );
}

function QuizArtifact({
  artifact,
}: {
  artifact: Extract<ChatArtifact, { kind: "quiz" }>;
}) {
  const [phase, setPhase] = useState<"idle" | "playing" | "done">("idle");
  const [answers, setAnswers] = useState<number[]>([]);

  return (
    <div className="mt-3 rounded-xl border border-border bg-card/60 p-3">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-pill bg-thinking-soft text-thinking shrink-0">
          <HelpCircle className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">{artifact.title}</p>
          <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
            {artifact.preview}
          </p>
          {phase === "idle" ? (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setPhase("playing")}
                className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1 text-xs font-semibold text-background hover:opacity-90"
              >
                <ChevronDown className="h-3 w-3" />
                Start quiz
              </button>
            </div>
          ) : null}
          {phase === "done" ? (
            <div className="mt-2 flex items-center gap-3">
              <p className="text-xs text-muted-foreground tabular-nums">
                {scoreOf(artifact.payload.questions, answers)} / {artifact.payload.questions.length} correct
              </p>
              <button
                type="button"
                onClick={() => {
                  setAnswers([]);
                  setPhase("playing");
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium text-foreground hover:bg-muted/40"
              >
                <RotateCcw className="h-3 w-3" />
                Retry
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {phase === "playing" ? (
        <div className="mt-4 border-t border-border/60 pt-4">
          <QuizPlayer
            conceptName={artifact.payload.conceptName}
            questions={artifact.payload.questions}
            onComplete={(picked) => {
              setAnswers(picked);
              setPhase("done");
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

function downloadGuide(guide: Guide) {
  if (typeof window === "undefined") return;
  const md = serializeToMarkdown(guide);
  const filename = `${slug(guide.conceptName) || "study-guide"}.md`;
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function scoreOf(questions: Question[], answers: number[]): number {
  return questions.reduce(
    (acc, q, i) => acc + (answers[i] === q.correctIndex ? 1 : 0),
    0,
  );
}
