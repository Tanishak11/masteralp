import { CheckCircle2, AlertCircle } from "lucide-react";
import Image from "next/image";
import { VisionResultLine, type VisionLine } from "./VisionResultLine";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * UX Wave 3 — line-by-line vision-tutor panel.
 *
 * Renders the photo on the left + a stack of `<VisionResultLine>` on the
 * right. Tallies OK / WRONG / PARTIAL counts in the header so the
 * student gets a glance summary before drilling into a specific line.
 */

type Props = {
  imageUrl: string;
  taskDescription?: string | null;
  lines: VisionLine[];
};

export function VisionLineByLinePanel({ imageUrl, taskDescription, lines }: Props) {
  const ok = lines.filter((l) => l.verdict === "OK").length;
  const wrong = lines.filter((l) => l.verdict === "WRONG").length;
  const partial = lines.filter((l) => l.verdict === "PARTIAL").length;

  return (
    <section className="rounded-pebble border border-border bg-card shadow-depth-2 overflow-hidden">
      <header className="bg-surface-warm border-b border-border p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-muted">
            Atlas read your work line by line
          </p>
          {taskDescription && (
            <p className="mt-0.5 text-sm font-medium text-ink-strong">{taskDescription}</p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Badge
            variant="outline"
            className={cn(
              "rounded-pill text-[10px] font-bold uppercase tracking-widest border-progress/30 bg-progress-soft text-progress-deep",
            )}
          >
            <CheckCircle2 className="h-3 w-3 mr-1" />
            {ok} ok
          </Badge>
          {partial > 0 && (
            <Badge
              variant="outline"
              className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-momentum/30 bg-momentum-soft text-momentum-deep"
            >
              <AlertCircle className="h-3 w-3 mr-1" />
              {partial} partial
            </Badge>
          )}
          {wrong > 0 && (
            <Badge
              variant="outline"
              className="rounded-pill text-[10px] font-bold uppercase tracking-widest border-destructive/30 bg-destructive/10 text-destructive"
            >
              <AlertCircle className="h-3 w-3 mr-1" />
              {wrong} wrong
            </Badge>
          )}
        </div>
      </header>

      <div className="grid gap-5 p-5 md:grid-cols-[minmax(0,260px)_1fr]">
        <div className="rounded-card overflow-hidden border border-border bg-muted relative h-64 md:h-auto">
          <Image
            src={imageUrl}
            alt="Photographed work"
            fill
            sizes="(max-width: 768px) 100vw, 260px"
            className="object-contain"
          />
        </div>
        <ul className="space-y-2">
          {lines.length === 0 ? (
            <li className="text-sm text-ink-muted">
              Atlas didn't extract any lines from this submission.
            </li>
          ) : (
            lines.map((line) => <VisionResultLine key={line.index} line={line} />)
          )}
        </ul>
      </div>
    </section>
  );
}
