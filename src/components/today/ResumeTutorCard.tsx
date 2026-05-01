import Link from "next/link";
import { db } from "@/lib/db";
import { TUTOR_AGENTS, type TutorMode } from "@/lib/agents/definitions/tutors";
import { MessageCircle, ArrowRight } from "lucide-react";

const RESUME_WINDOW_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface Props {
  studentId: string;
  courseId: string;
}

/**
 * UX Wave 1 — warm-styled "Resume your tutor" card.
 *
 * Server component. Renders nothing if the student has no tutor activity
 * in the last 7 days. Otherwise shows the most recent thread's mode + the
 * last user question as a one-click way back into the conversation.
 */
export async function ResumeTutorCard({ studentId, courseId }: Props) {
  const recent = await db.tutorMessage.findFirst({
    where: {
      studentId,
      courseId,
      role: "user",
      createdAt: { gte: new Date(Date.now() - RESUME_WINDOW_MS) },
    },
    orderBy: { createdAt: "desc" },
    select: { mode: true, content: true, createdAt: true },
  });
  if (!recent) return null;

  const mode = recent.mode as TutorMode;
  const agent = mode in TUTOR_AGENTS ? TUTOR_AGENTS[mode] : null;
  if (!agent) return null;

  const text =
    recent.content && typeof recent.content === "object"
      ? ((recent.content as { text?: unknown }).text as string | undefined)
      : undefined;
  if (!text) return null;

  const ageLabel = formatAge(Date.now() - recent.createdAt.getTime());

  return (
    <Link
      href={`/student/courses/${courseId}/mastery-path/tutor/${mode}`}
      className="group flex items-center gap-4 rounded-card border border-border bg-card p-4 shadow-depth-1 transition-all duration-150 hover:shadow-depth-2 hover:border-thinking/30"
    >
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-thinking-soft text-thinking">
        <MessageCircle className="h-4 w-4" strokeWidth={1.8} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-ink-muted">
          <span>Pick up with {agent.label}</span>
          <span aria-hidden>·</span>
          <span>{ageLabel}</span>
        </div>
        <p className="mt-1 truncate text-sm font-medium text-ink-strong" title={text}>
          “{text}”
        </p>
      </div>
      <ArrowRight className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-thinking" />
    </Link>
  );
}

function formatAge(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
