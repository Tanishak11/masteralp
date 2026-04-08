"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Trophy, Flame, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface LeaderboardEntry {
  rank: number;
  name: string;
  avgScore: number | null;
  assessmentsTaken: number;
  streak: number;
  isCurrentUser: boolean;
}

export function CourseLeaderboard({ courseId }: { courseId: string }) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchLeaderboard = useCallback(async () => {
    try {
      const res = await fetch(`/api/courses/${courseId}/leaderboard`);
      if (res.ok) {
        const data = await res.json();
        setEntries(data.leaderboard);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    fetchLeaderboard();
  }, [fetchLeaderboard]);

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (entries.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-medium flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-500" />
          Class Leaderboard
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-1">
          {entries.slice(0, 10).map((entry) => (
            <div
              key={entry.rank}
              className={cn(
                "flex items-center gap-3 py-2.5 px-3 rounded-lg text-sm",
                entry.isCurrentUser && "bg-primary/5 border border-primary/20"
              )}
            >
              <span
                className={cn(
                  "font-bold tabular-nums w-6 text-center",
                  entry.rank === 1 && "text-amber-500",
                  entry.rank === 2 && "text-zinc-400",
                  entry.rank === 3 && "text-amber-700"
                )}
              >
                {entry.rank}
              </span>
              <span className={cn("flex-1 truncate", entry.isCurrentUser && "font-semibold")}>
                {entry.name}
                {entry.isCurrentUser && (
                  <Badge variant="secondary" className="ml-2 text-[10px] py-0">You</Badge>
                )}
              </span>
              {entry.streak > 0 && (
                <span className="flex items-center gap-0.5 text-xs text-orange-500">
                  <Flame className="h-3 w-3" />
                  {entry.streak}
                </span>
              )}
              <span className="font-semibold tabular-nums">
                {entry.avgScore != null ? `${entry.avgScore}%` : "—"}
              </span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
