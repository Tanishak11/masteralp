import Link from "next/link";
import { TUTOR_CARDS } from "@/lib/agents/definitions/tutors";
import { Sparkles, Compass, MessageCircleQuestion, BookOpen, Clock, FileText } from "lucide-react";

const ICONS: Record<string, typeof Sparkles> = {
  explain: Sparkles,
  lost: Compass,
  quiz: MessageCircleQuestion,
  homework: BookOpen,
  cram: Clock,
  guide: FileText,
};

export function TutorCardGrid({ courseId }: { courseId: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {TUTOR_CARDS.map((card) => {
        const Icon = ICONS[card.mode] ?? Sparkles;
        const inner = (
          <div
            className={`flex h-full flex-col gap-2 rounded-2xl border bg-card p-5 shadow-sm transition-all ${
              card.available ? "hover:border-foreground/30 hover:shadow-md" : "opacity-50"
            }`}
          >
            <div className="flex items-center gap-2">
              <Icon className="h-4 w-4" />
              <h3 className="text-sm font-semibold">{card.title}</h3>
              {!card.available && (
                <span className="ml-auto rounded-full bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                  soon
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{card.subtitle}</p>
          </div>
        );
        return card.available ? (
          <Link key={card.mode} href={`/student/courses/${courseId}/mastery-path/tutor/${card.mode}`}>
            {inner}
          </Link>
        ) : (
          <div key={card.mode} aria-disabled>
            {inner}
          </div>
        );
      })}
    </div>
  );
}
