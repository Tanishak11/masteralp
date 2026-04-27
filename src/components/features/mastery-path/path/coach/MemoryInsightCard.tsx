import Link from "next/link";
import { BrainCircuit } from "lucide-react";

import type { CoachMemoryInsight } from "@/lib/services/path-view-model";

import { CoachCardShell } from "./CoachCardShell";

interface Props {
  memory: CoachMemoryInsight;
  courseId: string;
}

const TYPE_LABEL = {
  MISCONCEPTION: "Misconception",
  PREFERENCE: "Preference",
  GOAL: "Goal",
  FACT: "Fact",
  BEHAVIOR: "Behavior",
} as const;

const TYPE_TONE = {
  MISCONCEPTION: "bg-rose-500/12 text-rose-300 ring-rose-300/30",
  PREFERENCE: "bg-sky-500/12 text-sky-300 ring-sky-300/30",
  GOAL: "bg-emerald-500/12 text-emerald-300 ring-emerald-300/30",
  FACT: "bg-foreground/8 text-foreground/80 ring-foreground/15",
  BEHAVIOR: "bg-amber-500/12 text-amber-200 ring-amber-200/30",
} as const;

/**
 * A single memory entry surfaced from AgentMemory. Convinces the student that
 * the agent is using their personal data and gives them a clear path to
 * managing it (the Manage memory link).
 */
export function MemoryInsightCard({ memory, courseId }: Props) {
  return (
    <CoachCardShell
      eyebrow="What I remember"
      icon={<BrainCircuit className="h-3 w-3" />}
      tone="info"
    >
      <span
        className={`inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${TYPE_TONE[memory.type]}`}
      >
        {TYPE_LABEL[memory.type]}
      </span>
      <p className="mt-2 line-clamp-3 text-[12px] leading-snug text-foreground/90">
        {memory.content}
      </p>
      <div className="mt-3">
        <Link
          href={`/student/courses/${courseId}/mastery-path/memory`}
          className="text-[11px] font-medium text-sky-300 underline-offset-2 hover:underline"
        >
          Manage memory →
        </Link>
      </div>
    </CoachCardShell>
  );
}
