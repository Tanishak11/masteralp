"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ArrowLeft,
  Download,
  FileText,
  Loader2,
  Presentation,
  Trash2,
} from "lucide-react";
import type { TeachingPackContent } from "@/lib/services/teaching-pack-generator";

interface Props {
  courseId: string;
  pack: {
    id: string;
    title: string;
    createdAt: string;
    content: TeachingPackContent;
  };
}

export function TeachingPackDetail({ courseId, pack }: Props) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [openNotes, setOpenNotes] = useState<Record<number, boolean>>({});

  async function handleDelete() {
    if (!confirm("Delete this teaching pack? This cannot be undone.")) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/teaching-packs/${pack.id}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Delete failed");
      router.push(`/professor/courses/${courseId}/teaching`);
      router.refresh();
    } catch {
      setDeleting(false);
      alert("Could not delete the pack. Try again in a moment.");
    }
  }

  const slides = pack.content.slideDeck.slides;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/professor/courses/${courseId}/teaching`}
          className="inline-flex items-center text-xs text-muted-foreground hover:text-primary transition-colors mb-3"
        >
          <ArrowLeft className="mr-1 h-3 w-3" />
          All teaching packs
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">
              {pack.title}
            </h1>
            <div className="text-xs text-muted-foreground mt-1 flex items-center gap-2 flex-wrap">
              {pack.content.weekLabel && (
                <Badge variant="secondary">{pack.content.weekLabel}</Badge>
              )}
              {pack.content.customPrompt && (
                <Badge variant="outline">Custom focus</Badge>
              )}
              <span>
                Created {new Date(pack.createdAt).toLocaleString()}
              </span>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleDelete}
            disabled={deleting}
            className="text-destructive hover:text-destructive"
          >
            {deleting ? (
              <Loader2 className="mr-2 h-3 w-3 animate-spin" />
            ) : (
              <Trash2 className="mr-2 h-3 w-3" />
            )}
            Delete
          </Button>
        </div>
      </div>

      <Tabs defaultValue="notes">
        <TabsList>
          <TabsTrigger value="notes">
            <FileText className="mr-1.5 h-3.5 w-3.5" />
            Lecture notes
          </TabsTrigger>
          <TabsTrigger value="slides">
            <Presentation className="mr-1.5 h-3.5 w-3.5" />
            Slides ({slides.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="notes" className="mt-4">
          <Card>
            <CardContent className="pt-6">
              <article className="prose prose-sm dark:prose-invert max-w-none whitespace-pre-wrap break-words font-sans">
                {pack.content.lectureNotes.markdown}
              </article>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="slides" className="mt-4">
          <div className="flex items-center justify-end mb-3">
            <Button asChild>
              <a
                href={`/api/courses/${courseId}/teaching-packs/${pack.id}/pptx`}
                download
              >
                <Download className="mr-2 h-4 w-4" />
                Download .pptx
              </a>
            </Button>
          </div>

          <ol className="space-y-6">
            {slides.map((s, i) => {
              const num = i + 1;
              const total = slides.length;
              const isSubBullet = (b: string) => /^\s{2,}[•\-*]/.test(b);
              return (
                <li key={i}>
                  <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-3">
                    {/* The slide itself — 16:9, white bg, indigo accent bar — mirrors PPTX. */}
                    <div className="relative aspect-[16/9] rounded-xl border bg-white text-slate-900 shadow-sm overflow-hidden dark:border-slate-700">
                      <div className="absolute inset-y-0 left-0 w-1.5 bg-indigo-600" />
                      <div className="absolute inset-0 pl-6 pr-5 pt-4 pb-4 flex flex-col">
                        <div className="text-[10px] font-bold tracking-[0.18em] text-slate-500 uppercase">
                          Slide {String(num).padStart(2, "0")} / {String(total).padStart(2, "0")}
                        </div>
                        <h3 className="mt-1 text-xl md:text-2xl font-bold leading-tight">
                          {s.title}
                        </h3>
                        <div className="mt-2 h-px bg-slate-200" />
                        <ul className="mt-3 space-y-1.5 text-sm md:text-[15px] text-slate-800 flex-1 overflow-hidden">
                          {s.bullets.map((b, j) => {
                            const sub = isSubBullet(b);
                            const text = sub
                              ? b.replace(/^\s+[•\-*]\s*/, "")
                              : b;
                            return (
                              <li
                                key={j}
                                className={
                                  sub
                                    ? "flex gap-2 pl-5"
                                    : "flex gap-2"
                                }
                              >
                                <span className="text-indigo-600 shrink-0">
                                  {sub ? "○" : "•"}
                                </span>
                                <span>{text}</span>
                              </li>
                            );
                          })}
                        </ul>
                        <div className="mt-2 pt-2 border-t border-slate-200 text-[10px] text-slate-500 flex items-center justify-between">
                          <span className="truncate">
                            {pack.content.courseCode}
                            {pack.content.weekLabel
                              ? `  ·  ${pack.content.weekLabel}`
                              : ""}
                          </span>
                          <span className="tabular-nums">
                            {num} / {total}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Speaker notes — open by default for the matching slide. */}
                    <div className="rounded-xl border bg-muted/30 p-4">
                      <div className="flex items-center justify-between mb-2">
                        <div className="text-[10px] font-bold tracking-[0.18em] text-muted-foreground uppercase">
                          Speaker notes
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenNotes((prev) => ({
                              ...prev,
                              [i]: prev[i] === false ? true : false,
                            }))
                          }
                          className="text-[10px] text-muted-foreground hover:text-primary transition-colors"
                        >
                          {openNotes[i] === false ? "Show" : "Hide"}
                        </button>
                      </div>
                      {openNotes[i] !== false && (
                        <p className="text-sm text-foreground/85 whitespace-pre-wrap leading-relaxed">
                          {s.notes?.trim() || (
                            <span className="text-muted-foreground italic">
                              No notes for this slide.
                            </span>
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </TabsContent>
      </Tabs>
    </div>
  );
}
