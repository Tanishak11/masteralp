import { Sparkles } from "lucide-react";

interface Props {
  studentName?: string;
  courseName: string;
  projectedGrade: { score: number; label: string };
  generatedAt: string;
  source: "lru" | "postgres" | "fresh" | "director-cached" | "director-fresh";
}

export function TodayHero({ studentName, courseName, projectedGrade, generatedAt, source }: Props) {
  const greeting = studentName ? `Hey ${studentName}` : "Welcome back";
  const score = Math.round(projectedGrade.score);
  const tone =
    score >= 75 ? "text-emerald-600" : score >= 55 ? "text-amber-600" : "text-rose-600";

  return (
    <div className="rounded-2xl border bg-gradient-to-br from-background to-muted/40 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5" />
            Today
          </div>
          <h1 className="mt-2 text-2xl font-semibold">
            {greeting}. Here&apos;s your move for {courseName}.
          </h1>
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase tracking-wide text-muted-foreground">AlpScore</div>
          <div className={`text-4xl font-bold tabular-nums ${tone}`}>{score}</div>
          <div className="text-xs text-muted-foreground">{projectedGrade.label}</div>
        </div>
      </div>
      <div className="mt-4 text-[11px] text-muted-foreground">
        Plan generated {new Date(generatedAt).toLocaleTimeString()} · {source}
      </div>
    </div>
  );
}
