"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CalendarDays,
  FileText,
  Loader2,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Upload,
  Sparkles,
  BookOpen,
  Plus,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

// ───────────────────────────────────────────────────────────────────────────
//  syllabus-tab.tsx
//
//  Top-level client component for the Syllabus sub-tab. Renders one of:
//    - empty state (no syllabus) → paste text OR pick existing material
//    - PARSING spinner with polling
//    - READY / NEEDS_REVIEW → week+lesson+keydate tree with edit/delete actions
//    - FAILED → retry CTA
// ───────────────────────────────────────────────────────────────────────────

type LinkSource = "EXACT" | "FUZZY" | "AI_INFERRED" | "MANUAL" | "UNLINKED";
type KeyDateType =
  | "EXAM"
  | "MIDTERM"
  | "FINAL"
  | "ASSIGNMENT_DUE"
  | "PROJECT_DUE"
  | "HOLIDAY"
  | "BREAK"
  | "DROP_DEADLINE"
  | "OTHER";
type LessonKind =
  | "LECTURE"
  | "DISCUSSION"
  | "LAB"
  | "RECITATION"
  | "EXAM"
  | "HOLIDAY"
  | "REVIEW"
  | "OTHER";
type ParseStatus = "PENDING" | "PARSING" | "READY" | "FAILED" | "NEEDS_REVIEW";

interface LinkedEntity {
  id: string;
  extractedName: string;
  topic?: { id: string; name: string } | null;
  concept?: { id: string; name: string } | null;
  objective?: { id: string; code: string; description: string } | null;
  linkSource: LinkSource;
}

interface SyllabusLesson {
  id: string;
  weekId: string;
  lessonNumber: number;
  globalLessonNumber: number | null;
  kind: LessonKind;
  title: string;
  summary: string | null;
  scheduledAt: string | null;
  durationMinutes: number | null;
  topics: LinkedEntity[];
  concepts: LinkedEntity[];
  objectives: LinkedEntity[];
  materials: { id: string; title: string }[];
}

interface SyllabusWeek {
  id: string;
  weekNumber: number;
  startDate: string;
  endDate: string;
  title: string | null;
  theme: string | null;
  isBreak: boolean;
  lessons: SyllabusLesson[];
}

interface SyllabusKeyDateEntity {
  id: string;
  topicId?: string | null;
  conceptId?: string | null;
  extractedName: string;
  linkSource: LinkSource;
  topic?: { id: string; name: string } | null;
  concept?: { id: string; name: string } | null;
}

interface SyllabusKeyDate {
  id: string;
  type: KeyDateType;
  title: string;
  description: string | null;
  date: string;
  endDate: string | null;
  assessmentId: string | null;
  assessment: { id: string; title: string } | null;
  gradeWeight: number | null;
  weightDisplay: string | null;
  specText: string | null;
  rubricCriteria: unknown;
  partnerMode: string | null;
  estimatedHours: number | null;
  isGraded: boolean;
  topics: SyllabusKeyDateEntity[];
  concepts: SyllabusKeyDateEntity[];
}

interface SyllabusData {
  id: string;
  title: string;
  description: string | null;
  termStartDate: string;
  termEndDate: string;
  timeZone: string;
  parseStatus: ParseStatus;
  parseError: string | null;
  isPublished: boolean;
  gradeBreakdown: unknown;
  weeks: SyllabusWeek[];
  keyDates: SyllabusKeyDate[];
  sourceMaterial: { id: string; title: string } | null;
}

interface Props {
  courseId: string;
  courseCode: string;
  courseTitle: string;
}

export function SyllabusTab({ courseId, courseCode, courseTitle }: Props) {
  const qc = useQueryClient();
  const [uploadOpen, setUploadOpen] = useState(false);

  const syllabusQuery = useQuery({
    queryKey: ["course-syllabus", courseId],
    queryFn: async () => {
      const res = await fetch(`/api/courses/${courseId}/syllabus`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(await res.text());
      const body = (await res.json()) as { syllabus: SyllabusData };
      return body.syllabus;
    },
    refetchInterval: (q) => {
      const s = q.state.data as SyllabusData | null | undefined;
      return s?.parseStatus === "PARSING" ? 2000 : false;
    },
  });

  const invalidate = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["course-syllabus", courseId] });
  }, [courseId, qc]);

  const reparse = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/courses/${courseId}/syllabus/reparse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast.success("Reparse complete");
      invalidate();
    },
    onError: (err) => toast.error(`Reparse failed: ${err instanceof Error ? err.message : "unknown"}`),
  });

  const publish = useMutation({
    mutationFn: async (isPublished: boolean) => {
      const res = await fetch(`/api/courses/${courseId}/syllabus`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublished }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: (_d, isPublished) => {
      toast.success(isPublished ? "Syllabus published" : "Syllabus unpublished");
      invalidate();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Publish failed"),
  });

  const del = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/courses/${courseId}/syllabus`, { method: "DELETE" });
      if (!res.ok) throw new Error(await res.text());
    },
    onSuccess: () => {
      toast.success("Syllabus deleted");
      invalidate();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Delete failed"),
  });

  if (syllabusQuery.isLoading) {
    return (
      <Card>
        <CardContent className="py-16 flex items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading syllabus…
        </CardContent>
      </Card>
    );
  }

  const syllabus = syllabusQuery.data;

  // ── Empty state: no syllabus yet ──
  if (!syllabus) {
    return (
      <>
        <SyllabusEmptyState onOpen={() => setUploadOpen(true)} />
        <SyllabusUploadDialog
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          courseId={courseId}
          courseCode={courseCode}
          courseTitle={courseTitle}
          onCreated={() => {
            setUploadOpen(false);
            invalidate();
          }}
        />
      </>
    );
  }

  // ── Parsing: show progress + let user cancel via delete ──
  if (syllabus.parseStatus === "PARSING") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin" /> Parsing syllabus…
          </CardTitle>
          <CardDescription>
            MasterAlp is breaking this syllabus into weeks and lessons. Should take under a minute.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="ghost" onClick={() => del.mutate()} disabled={del.isPending}>
            Cancel and remove
          </Button>
        </CardContent>
      </Card>
    );
  }

  // ── Failed: show error + retry ──
  if (syllabus.parseStatus === "FAILED") {
    return (
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-5 w-5" /> Parse failed
          </CardTitle>
          <CardDescription>{syllabus.parseError ?? "Unknown error."}</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Button onClick={() => reparse.mutate()} disabled={reparse.isPending}>
            {reparse.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            <span className="ml-2">Retry parse</span>
          </Button>
          <Button variant="ghost" onClick={() => del.mutate()}>
            Delete and start over
          </Button>
        </CardContent>
      </Card>
    );
  }

  // ── Ready / needs-review: full tree view ──
  return (
    <div className="space-y-4">
      <SyllabusHeader
        syllabus={syllabus}
        onReparse={() => reparse.mutate()}
        onTogglePublish={() => publish.mutate(!syllabus.isPublished)}
        onDelete={() => {
          if (confirm("Delete this syllabus? Lesson links on materials will be removed.")) {
            del.mutate();
          }
        }}
        isBusy={reparse.isPending || publish.isPending || del.isPending}
      />
      <ProfGradeBreakdownCard breakdown={syllabus.gradeBreakdown} />
      {syllabus.keyDates.length > 0 && (
        <KeyDatesTimeline keyDates={syllabus.keyDates} />
      )}
      <GradedDeliverablesList keyDates={syllabus.keyDates} />
      <UnlinkedSummary weeks={syllabus.weeks} keyDates={syllabus.keyDates} />
      <WeekList weeks={syllabus.weeks} courseId={courseId} onMutate={invalidate} />
    </div>
  );
}

// ── Subcomponents ─────────────────────────────────────────────────────────

function SyllabusEmptyState({ onOpen }: { onOpen: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5" /> Upload course syllabus
        </CardTitle>
        <CardDescription>
          Drop in your syllabus PDF (or paste the text). MasterAlp parses it into a week-by-week
          outline so daily practice aligns with where the class is. Optional but recommended —
          it powers the current-week boost in student study plans.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button onClick={onOpen}>
          <Upload className="h-4 w-4 mr-2" /> Upload syllabus
        </Button>
      </CardContent>
    </Card>
  );
}

function SyllabusUploadDialog({
  open,
  onClose,
  courseId,
  courseCode,
  courseTitle,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  onCreated: () => void;
}) {
  const [mode, setMode] = useState<"material" | "text">("text");
  const [rawText, setRawText] = useState("");
  const [materialId, setMaterialId] = useState("");
  const [busy, setBusy] = useState(false);

  // Load the professor's materials for this course so they can pick one.
  // The materials API returns an array directly; we also pass
  // scope=professor so the result is exactly what the Materials tab shows
  // for the course (materials uploaded by the professor for this course).
  const materials = useQuery({
    queryKey: ["course-materials-simple", courseId],
    queryFn: async () => {
      const res = await fetch(`/api/materials?scope=professor&courseId=${courseId}`);
      if (!res.ok) return [];
      const data = (await res.json()) as
        | { id: string; title: string; processingStatus: string }[]
        | { materials?: { id: string; title: string; processingStatus: string }[] };
      // Endpoint historically returned an array; wrapper shape added for safety.
      if (Array.isArray(data)) return data;
      return data.materials ?? [];
    },
    enabled: open && mode === "material",
  });

  async function submit() {
    setBusy(true);
    try {
      const body =
        mode === "material"
          ? { mode, materialId, title: `${courseCode} Syllabus` }
          : { mode, rawText, title: `${courseCode} Syllabus` };
      const res = await fetch(`/api/courses/${courseId}/syllabus`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Upload failed" }));
        throw new Error(err.error || "Upload failed");
      }
      const result = (await res.json()) as { parseStatus: string };
      toast.success(
        result.parseStatus === "NEEDS_REVIEW"
          ? "Parsed — please review the extracted structure"
          : "Syllabus parsed"
      );
      onCreated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Upload {courseTitle} syllabus</DialogTitle>
          <DialogDescription>
            We&apos;ll parse the text into a week-by-week outline. Take a minute to review before
            publishing.
          </DialogDescription>
        </DialogHeader>
        <Tabs value={mode} onValueChange={(v) => setMode(v as "material" | "text")}>
          <TabsList>
            <TabsTrigger value="text">Paste text</TabsTrigger>
            <TabsTrigger value="material">Pick existing material</TabsTrigger>
          </TabsList>
          <TabsContent value="text" className="space-y-2 mt-4">
            <Textarea
              rows={12}
              placeholder="Paste the full syllabus text here…"
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Minimum 20 characters. Longer, more structured syllabi parse best.
            </p>
          </TabsContent>
          <TabsContent value="material" className="space-y-2 mt-4">
            <div className="border rounded-md max-h-64 overflow-y-auto">
              {(materials.data ?? []).length === 0 && (
                <div className="p-4 text-sm text-muted-foreground">
                  No materials yet. Upload your syllabus through the Materials tab first, or paste text above.
                </div>
              )}
              {(materials.data ?? []).map((m) => {
                const notReady = m.processingStatus !== "READY";
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={notReady}
                    onClick={() => !notReady && setMaterialId(m.id)}
                    className={`w-full text-left px-3 py-2 text-sm border-b last:border-b-0 ${
                      notReady
                        ? "opacity-50 cursor-not-allowed"
                        : "hover:bg-muted"
                    } ${materialId === m.id ? "bg-muted" : ""}`}
                    title={
                      notReady
                        ? "This material is still processing. Try again once it's READY."
                        : undefined
                    }
                  >
                    <FileText className="inline h-3.5 w-3.5 mr-2" />
                    {m.title}
                    <span className="ml-2 text-xs text-muted-foreground">
                      {m.processingStatus}
                    </span>
                  </button>
                );
              })}
            </div>
          </TabsContent>
        </Tabs>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={
              busy ||
              (mode === "text" && rawText.trim().length < 20) ||
              (mode === "material" && !materialId)
            }
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Sparkles className="h-4 w-4 mr-2" />}
            Parse syllabus
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SyllabusHeader({
  syllabus,
  onReparse,
  onTogglePublish,
  onDelete,
  isBusy,
}: {
  syllabus: SyllabusData;
  onReparse: () => void;
  onTogglePublish: () => void;
  onDelete: () => void;
  isBusy: boolean;
}) {
  const weekCount = syllabus.weeks.length;
  const lessonCount = syllabus.weeks.reduce((n, w) => n + w.lessons.length, 0);
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5" />
            {syllabus.title}
            {syllabus.parseStatus === "NEEDS_REVIEW" && (
              <Badge variant="secondary" className="ml-2">
                Needs review
              </Badge>
            )}
            {syllabus.isPublished && (
              <Badge className="ml-2 bg-emerald-600 hover:bg-emerald-600/90">Published</Badge>
            )}
          </CardTitle>
          <CardDescription>
            {fmtDate(syllabus.termStartDate)} → {fmtDate(syllabus.termEndDate)} · {weekCount} weeks · {lessonCount} lessons
          </CardDescription>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={onReparse} disabled={isBusy}>
            <RefreshCw className="h-3.5 w-3.5 mr-1" /> Reparse
          </Button>
          <Button
            variant={syllabus.isPublished ? "secondary" : "default"}
            size="sm"
            onClick={onTogglePublish}
            disabled={isBusy}
          >
            <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
            {syllabus.isPublished ? "Unpublish" : "Publish"}
          </Button>
          <Button variant="ghost" size="sm" onClick={onDelete} disabled={isBusy}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </CardHeader>
    </Card>
  );
}

function KeyDatesTimeline({ keyDates }: { keyDates: SyllabusKeyDate[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2">
          <CalendarDays className="h-4 w-4" /> Key dates
        </CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <div className="flex gap-3 min-w-max">
          {keyDates.map((kd) => (
            <div
              key={kd.id}
              className="flex-shrink-0 border rounded-md px-3 py-2 min-w-[160px]"
            >
              <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                {kd.type.replaceAll("_", " ")}
              </div>
              <div className="text-sm font-medium">{kd.title}</div>
              <div className="text-xs text-muted-foreground">{fmtDate(kd.date)}</div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function UnlinkedSummary({
  weeks,
  keyDates,
}: {
  weeks: SyllabusWeek[];
  keyDates: SyllabusKeyDate[];
}) {
  const unlinkedCount = useMemo(() => {
    let n = 0;
    for (const w of weeks) {
      for (const l of w.lessons) {
        n += l.topics.filter((t) => t.linkSource === "UNLINKED").length;
        n += l.concepts.filter((c) => c.linkSource === "UNLINKED").length;
        n += l.objectives.filter((o) => o.linkSource === "UNLINKED").length;
      }
    }
    for (const k of keyDates) {
      n += k.topics.filter((t) => t.linkSource === "UNLINKED").length;
      n += k.concepts.filter((c) => c.linkSource === "UNLINKED").length;
    }
    return n;
  }, [weeks, keyDates]);

  if (unlinkedCount === 0) return null;
  return (
    <Card className="border-amber-300/50 bg-amber-50/30 dark:bg-amber-950/20">
      <CardContent className="flex items-center gap-3 py-3 text-sm">
        <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-300" />
        <span>
          <strong>{unlinkedCount}</strong> extracted topic / concept / objective{" "}
          {unlinkedCount === 1 ? "is" : "are"} not linked to your course taxonomy yet. Unlinked items
          don&apos;t feed the mastery boost. Expand a week or deliverable below to link them manually.
        </span>
      </CardContent>
    </Card>
  );
}

function ProfGradeBreakdownCard({ breakdown }: { breakdown: unknown }) {
  const categories = useMemo(() => {
    if (!Array.isArray(breakdown)) return [];
    const out: { category: string; weight: number; notes: string | null }[] = [];
    for (const item of breakdown) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.category !== "string") continue;
      if (typeof rec.weight !== "number" || !Number.isFinite(rec.weight)) continue;
      out.push({
        category: rec.category,
        weight: rec.weight,
        notes: typeof rec.notes === "string" ? rec.notes : null,
      });
    }
    return out;
  }, [breakdown]);
  if (categories.length === 0) return null;
  const total = categories.reduce((s, c) => s + c.weight, 0);
  const totalPct = Math.round(total * 100);
  const sane = totalPct >= 90 && totalPct <= 110;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">Grade breakdown</CardTitle>
        <CardDescription>Course-level composition extracted from the syllabus.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {categories.map((c) => {
          const pct = Math.round(c.weight * 100);
          return (
            <div key={c.category} className="text-sm">
              <div className="flex items-center justify-between">
                <span className="font-medium">{c.category}</span>
                <span className="text-muted-foreground tabular-nums">{pct}%</span>
              </div>
              <div className="h-1.5 mt-0.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full bg-primary"
                  style={{ width: `${Math.min(100, pct)}%` }}
                />
              </div>
              {c.notes && (
                <div className="text-xs text-muted-foreground mt-0.5">{c.notes}</div>
              )}
            </div>
          );
        })}
        {!sane && (
          <div className="text-xs text-amber-700 dark:text-amber-300 pt-1">
            Weights sum to {totalPct}% — check the syllabus for a typo.
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function GradedDeliverablesList({ keyDates }: { keyDates: SyllabusKeyDate[] }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const graded = keyDates.filter((k) => k.isGraded);
  if (graded.length === 0) return null;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">Graded deliverables</CardTitle>
        <CardDescription>
          Click a row to review the spec, rubric, and linked concepts. Students see this on their
          graded-work page.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {graded.map((k) => {
          const expanded = expandedId === k.id;
          const weight =
            k.weightDisplay ??
            (k.gradeWeight != null ? `${Math.round(k.gradeWeight * 100)}%` : null);
          return (
            <div key={k.id} className="border rounded-md overflow-hidden">
              <button
                type="button"
                onClick={() => setExpandedId(expanded ? null : k.id)}
                className="w-full text-left px-3 py-2 hover:bg-muted flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Badge variant="outline" className="text-[10px] shrink-0">
                    {k.type.replaceAll("_", " ")}
                  </Badge>
                  <span className="text-sm font-medium truncate">{k.title}</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground shrink-0">
                  {weight && <Badge variant="secondary" className="text-[10px]">{weight}</Badge>}
                  <span>{fmtDate(k.date)}</span>
                </div>
              </button>
              {expanded && <KeyDateDetailsPanel keyDate={k} />}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function KeyDateDetailsPanel({ keyDate }: { keyDate: SyllabusKeyDate }) {
  const rubric = useMemo(() => {
    const r = keyDate.rubricCriteria;
    if (!Array.isArray(r)) return [];
    return r
      .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
      .map((x) => ({
        criterion: typeof x.criterion === "string" ? x.criterion : "(no criterion)",
        weight:
          typeof x.weight === "number" && Number.isFinite(x.weight) ? x.weight : null,
        description: typeof x.description === "string" ? x.description : null,
        maxPoints:
          typeof x.maxPoints === "number" && Number.isFinite(x.maxPoints)
            ? x.maxPoints
            : null,
      }));
  }, [keyDate.rubricCriteria]);

  return (
    <div className="px-3 py-3 border-t bg-muted/30 space-y-3 text-sm">
      <div className="flex flex-wrap gap-2">
        {keyDate.partnerMode && keyDate.partnerMode !== "individual" && (
          <Badge variant="secondary" className="text-[10px]">
            Partner: {keyDate.partnerMode}
          </Badge>
        )}
        {keyDate.estimatedHours != null && (
          <Badge variant="outline" className="text-[10px]">
            ~{keyDate.estimatedHours}h
          </Badge>
        )}
        {keyDate.assessmentId && (
          <Badge variant="outline" className="text-[10px]">
            Linked assessment
          </Badge>
        )}
      </div>

      {keyDate.specText ? (
        <div>
          <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide mb-1">
            Spec
          </div>
          <p className="whitespace-pre-wrap text-xs leading-relaxed">
            {keyDate.specText}
          </p>
        </div>
      ) : (
        <div className="text-xs text-muted-foreground italic">
          No spec captured. Reparse or add it manually.
        </div>
      )}

      {rubric.length > 0 && (
        <div>
          <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide mb-1">
            Rubric
          </div>
          <ul className="space-y-1">
            {rubric.map((c, i) => (
              <li key={i} className="border-l-2 border-primary/40 pl-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{c.criterion}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {c.weight != null ? `${Math.round(c.weight * 100)}%` : ""}
                    {c.maxPoints != null ? ` · ${c.maxPoints} pts` : ""}
                  </span>
                </div>
                {c.description && (
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    {c.description}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(keyDate.topics.length > 0 || keyDate.concepts.length > 0) && (
        <div>
          <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide mb-1">
            Linked taxonomy
          </div>
          <div className="flex flex-wrap gap-1">
            {keyDate.topics.map((t) => (
              <EntityChip
                key={`t-${t.id}`}
                ref_={{
                  id: t.id,
                  extractedName: t.extractedName,
                  topic: t.topic ?? null,
                  concept: null,
                  objective: null,
                  linkSource: t.linkSource,
                }}
                kind="topic"
              />
            ))}
            {keyDate.concepts.map((c) => (
              <EntityChip
                key={`c-${c.id}`}
                ref_={{
                  id: c.id,
                  extractedName: c.extractedName,
                  topic: null,
                  concept: c.concept ?? null,
                  objective: null,
                  linkSource: c.linkSource,
                }}
                kind="concept"
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function WeekList({
  weeks,
  courseId,
  onMutate,
}: {
  weeks: SyllabusWeek[];
  courseId: string;
  onMutate: () => void;
}) {
  if (weeks.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          Parser did not identify any weeks. Add one manually or reparse.
          <div className="mt-4">
            <AddWeekButton courseId={courseId} nextNumber={1} onAdded={onMutate} />
          </div>
        </CardContent>
      </Card>
    );
  }
  const nextNumber = Math.max(...weeks.map((w) => w.weekNumber)) + 1;
  return (
    <>
      {weeks.map((w) => (
        <WeekCard key={w.id} week={w} courseId={courseId} onMutate={onMutate} />
      ))}
      <div>
        <AddWeekButton courseId={courseId} nextNumber={nextNumber} onAdded={onMutate} />
      </div>
    </>
  );
}

function AddWeekButton({
  courseId,
  nextNumber,
  onAdded,
}: {
  courseId: string;
  nextNumber: number;
  onAdded: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const now = new Date();
          const res = await fetch(`/api/courses/${courseId}/syllabus/weeks`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              weekNumber: nextNumber,
              startDate: now.toISOString(),
              endDate: new Date(now.getTime() + 6 * 86400_000).toISOString(),
              title: `Week ${nextNumber}`,
            }),
          });
          if (!res.ok) throw new Error(await res.text());
          toast.success(`Week ${nextNumber} added`);
          onAdded();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Add week failed");
        } finally {
          setBusy(false);
        }
      }}
    >
      <Plus className="h-3.5 w-3.5 mr-1" /> Add week
    </Button>
  );
}

function WeekCard({
  week,
  courseId,
  onMutate,
}: {
  week: SyllabusWeek;
  courseId: string;
  onMutate: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Card>
      <CardHeader
        className="cursor-pointer select-none"
        onClick={() => setExpanded((x) => !x)}
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <BookOpen className="h-4 w-4" /> Week {week.weekNumber}
              {week.title && <span className="text-muted-foreground font-normal">— {week.title}</span>}
              {week.isBreak && (
                <Badge variant="secondary" className="text-xs">
                  Break
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              {fmtDate(week.startDate)} → {fmtDate(week.endDate)} · {week.lessons.length}{" "}
              {week.lessons.length === 1 ? "lesson" : "lessons"}
            </CardDescription>
          </div>
          <Button variant="ghost" size="sm">
            {expanded ? "Collapse" : "Expand"}
          </Button>
        </div>
      </CardHeader>
      {expanded && (
        <CardContent className="space-y-3 pt-0">
          {week.lessons.length === 0 && (
            <div className="text-sm text-muted-foreground italic">No lessons in this week.</div>
          )}
          {week.lessons.map((l) => (
            <LessonRow key={l.id} lesson={l} courseId={courseId} onDeleted={onMutate} />
          ))}
        </CardContent>
      )}
    </Card>
  );
}

function LessonRow({
  lesson,
  courseId,
  onDeleted,
}: {
  lesson: SyllabusLesson;
  courseId: string;
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  async function remove() {
    if (!confirm(`Delete "${lesson.title}"?`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/syllabus/lessons/${lesson.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(await res.text());
      toast.success("Lesson deleted");
      onDeleted();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border rounded-md p-3 space-y-2">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-sm font-medium">
            <span className="text-muted-foreground mr-1">#{lesson.lessonNumber}</span>
            {lesson.title}
            <Badge variant="outline" className="ml-2 text-[10px]">
              {lesson.kind}
            </Badge>
          </div>
          {lesson.summary && (
            <div className="text-xs text-muted-foreground mt-1">{lesson.summary}</div>
          )}
        </div>
        <Button variant="ghost" size="sm" onClick={remove} disabled={busy}>
          <Trash2 className="h-3 w-3" />
        </Button>
      </div>
      {(lesson.topics.length > 0 || lesson.concepts.length > 0 || lesson.objectives.length > 0) && (
        <div className="flex flex-wrap gap-1">
          {lesson.topics.map((t) => (
            <EntityChip key={`t-${t.id}`} ref_={t} kind="topic" />
          ))}
          {lesson.concepts.map((c) => (
            <EntityChip key={`c-${c.id}`} ref_={c} kind="concept" />
          ))}
          {lesson.objectives.map((o) => (
            <EntityChip key={`o-${o.id}`} ref_={o} kind="objective" />
          ))}
        </div>
      )}
      {lesson.materials.length > 0 && (
        <div className="text-xs text-muted-foreground">
          Materials: {lesson.materials.map((m) => m.title).join(", ")}
        </div>
      )}
    </div>
  );
}

function EntityChip({ ref_, kind }: { ref_: LinkedEntity; kind: "topic" | "concept" | "objective" }) {
  const label =
    ref_.topic?.name ??
    ref_.concept?.name ??
    ref_.objective?.description ??
    ref_.extractedName;
  const tone =
    ref_.linkSource === "UNLINKED"
      ? "border-amber-400 text-amber-700 dark:text-amber-300"
      : ref_.linkSource === "EXACT"
      ? "border-emerald-400 text-emerald-700 dark:text-emerald-300"
      : "border-muted-foreground/30 text-muted-foreground";
  const short = kind === "topic" ? "T" : kind === "concept" ? "C" : "O";
  return (
    <span className={`inline-flex items-center gap-1 border rounded-full px-2 py-0.5 text-[11px] ${tone}`}>
      <span className="opacity-60">{short}</span>
      {label}
      {ref_.linkSource === "UNLINKED" && <span className="opacity-70">·unlinked</span>}
    </span>
  );
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
