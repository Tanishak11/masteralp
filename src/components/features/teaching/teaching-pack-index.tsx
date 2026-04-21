"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, FileText, Sparkles, Presentation } from "lucide-react";

export interface WeekOption {
  weekNumber: number;
  label: string;
}

export interface PackListItem {
  id: string;
  title: string;
  weekLabel: string | null;
  slideCount: number;
  createdAt: string;
}

interface Props {
  courseId: string;
  weeks: WeekOption[];
  packs: PackListItem[];
}

export function TeachingPackIndex({ courseId, weeks, packs }: Props) {
  const router = useRouter();
  const [weekValue, setWeekValue] = useState<string>(
    weeks[0] ? String(weeks[0].weekNumber) : "none"
  );
  const [customPrompt, setCustomPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasWeek = weekValue !== "none";

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!hasWeek && !customPrompt.trim()) {
      setError(
        "Pick a syllabus week, or describe what you want in the focus field."
      );
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/teaching-packs`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            syllabusWeekNumber: hasWeek ? Number(weekValue) : null,
            customPrompt: customPrompt.trim() || null,
          }),
        }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Generation failed (${res.status})`);
      }
      const { pack } = await res.json();
      router.push(`/professor/courses/${courseId}/teaching/${pack.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Generate a teaching pack
          </CardTitle>
          <CardDescription>
            Lecture notes + matching slide deck, drafted from your syllabus
            week (and any uploaded course materials). Editable from PowerPoint
            or Google Slides after download.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleGenerate} className="space-y-4">
            {error && (
              <div className="bg-destructive/10 text-destructive text-sm rounded-lg px-4 py-3">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="week">Syllabus week</Label>
              {weeks.length === 0 ? (
                <div className="rounded-lg border border-dashed bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
                  No syllabus weeks found. Upload a syllabus on the{" "}
                  <Link
                    href={`/professor/courses/${courseId}/syllabus`}
                    className="text-primary underline"
                  >
                    Syllabus tab
                  </Link>
                  , or describe what you want in the custom focus below.
                </div>
              ) : (
                <Select
                  value={weekValue}
                  onValueChange={(v) => v != null && setWeekValue(v)}
                >
                  <SelectTrigger id="week" className="h-11">
                    <SelectValue placeholder="Pick a week" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">
                      No week — custom focus only
                    </SelectItem>
                    {weeks.map((w) => (
                      <SelectItem
                        key={w.weekNumber}
                        value={String(w.weekNumber)}
                      >
                        {w.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="customPrompt">
                Custom focus{" "}
                <span className="text-muted-foreground font-normal">
                  (optional override)
                </span>
              </Label>
              <textarea
                id="customPrompt"
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="e.g. Spend more time on edge cases for branch prediction; assume students have already done the reading."
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <p className="text-xs text-muted-foreground">
                {hasWeek
                  ? "Sharpens or overrides the week's default focus."
                  : "Required when no week is selected."}
              </p>
            </div>

            <Button
              type="submit"
              className="w-full h-11"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Drafting your lecture notes and slides…
                </>
              ) : (
                <>
                  <Sparkles className="mr-2 h-4 w-4" />
                  Generate teaching pack
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div>
        <h2 className="text-base font-semibold mb-3">Recent teaching packs</h2>
        {packs.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No teaching packs yet. Generate one above.
            </CardContent>
          </Card>
        ) : (
          <ul className="space-y-2">
            {packs.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/professor/courses/${courseId}/teaching/${p.id}`}
                  className="block rounded-lg border bg-card hover:bg-accent/30 transition-colors px-4 py-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-sm truncate">
                        {p.title}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-3">
                        {p.weekLabel && <span>{p.weekLabel}</span>}
                        <span className="inline-flex items-center gap-1">
                          <Presentation className="h-3 w-3" />
                          {p.slideCount} slides
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <FileText className="h-3 w-3" />
                          Lecture notes
                        </span>
                      </div>
                    </div>
                    <div className="text-xs text-muted-foreground shrink-0">
                      {new Date(p.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
