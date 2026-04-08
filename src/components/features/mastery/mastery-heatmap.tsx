"use client";

import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { AlertTriangle, HelpCircle } from "lucide-react";

interface ConceptDef {
  id: string;
  name: string;
}

interface MasteryEntry {
  conceptId: string;
  score: number;
  level: string;
  hasMisconceptions: boolean;
  isUnstable: boolean;
}

interface StudentRow {
  id: string;
  name: string;
  mastery: MasteryEntry[];
}

interface MasteryHeatmapProps {
  students: StudentRow[];
  concepts: ConceptDef[];
}

function getCellColor(level: string): string {
  switch (level) {
    case "MASTERED": return "bg-success";
    case "PROFICIENT": return "bg-blue-400";
    case "DEVELOPING": return "bg-yellow-400";
    case "BEGINNING": return "bg-amber-400";
    case "MISCONCEPTION": return "bg-destructive";
    case "NOT_STARTED": return "bg-zinc-200";
    default: return "bg-zinc-100 dark:bg-zinc-800";
  }
}

export function MasteryHeatmap({ students, concepts }: MasteryHeatmapProps) {
  if (students.length === 0 || concepts.length === 0) {
    return (
      <p className="text-sm text-muted-foreground text-center py-8">
        No mastery data available yet. Students need to complete assessments first.
      </p>
    );
  }

  return (
    <TooltipProvider delay={150}>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-background px-3 py-2 text-left font-medium text-muted-foreground">
                Student
              </th>
              {concepts.map((c) => (
                <th
                  key={c.id}
                  className="px-1 py-2 text-center font-medium text-muted-foreground"
                >
                  <span className="block max-w-20 truncate text-xs">
                    {c.name}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {students.map((student) => {
              const masteryMap = new Map(
                student.mastery.map((m) => [m.conceptId, m])
              );
              return (
                <tr key={student.id} className="border-t border-border/50">
                  <td className="sticky left-0 z-10 bg-background px-3 py-1.5 font-medium whitespace-nowrap">
                    {student.name}
                  </td>
                  {concepts.map((concept) => {
                    const m = masteryMap.get(concept.id);
                    const level = m?.level ?? "NOT_STARTED";
                    const score = m?.score ?? 0;
                    return (
                      <td key={concept.id} className="px-1 py-1.5">
                        <Tooltip>
                          <TooltipTrigger
                            className={cn(
                              "mx-auto flex h-7 w-7 items-center justify-center rounded cursor-default",
                              getCellColor(level)
                            )}
                          >
                            {m?.hasMisconceptions && (
                              <AlertTriangle className="h-3 w-3 text-white" />
                            )}
                            {m?.isUnstable && !m.hasMisconceptions && (
                              <HelpCircle className="h-3 w-3 text-white" />
                            )}
                          </TooltipTrigger>
                          <TooltipContent>
                            <p className="font-medium">{concept.name}</p>
                            <p className="text-xs">
                              {student.name}: {score}% ({level.replace(/_/g, " ").toLowerCase()})
                            </p>
                            {m?.hasMisconceptions && (
                              <p className="text-xs text-red-400">Misconception detected</p>
                            )}
                            {m?.isUnstable && (
                              <p className="text-xs text-amber-400">Unstable understanding</p>
                            )}
                          </TooltipContent>
                        </Tooltip>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </TooltipProvider>
  );
}
