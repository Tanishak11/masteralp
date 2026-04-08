"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { FileText, Loader2, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";

const MATERIAL_TYPES = [
  { value: "TEXTBOOK", label: "Textbook" },
  { value: "SLIDES", label: "Slides" },
  { value: "VIDEO", label: "Video" },
  { value: "ARTICLE", label: "Article" },
  { value: "NOTES", label: "Notes" },
  { value: "PRACTICE_SET", label: "Practice set" },
  { value: "OTHER", label: "Other" },
] as const;

type Material = {
  id: string;
  title: string;
  type: string;
  description: string | null;
  source: string | null;
  approvedForAi: boolean;
  tags: unknown;
  createdAt: string;
};

function formatMaterialType(type: string) {
  return (
    MATERIAL_TYPES.find((t) => t.value === type)?.label ??
    type.replace(/_/g, " ").toLowerCase()
  );
}

function parseTags(raw: string): string[] {
  return raw
    .split(/[,#]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function MaterialsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const queryClient = useQueryClient();
  const { data: materialsData, isLoading: loading } = useQuery({
    queryKey: ["course-materials", courseId],
    queryFn: async () => {
      const res = await fetch(`/api/courses/${courseId}/materials`);
      if (!res.ok) throw new Error("Failed to load materials");
      return res.json() as Promise<{ materials: Material[] }>;
    },
  });
  const materials = materialsData?.materials ?? [];
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [typeValue, setTypeValue] = useState<string>(MATERIAL_TYPES[0].value);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    const form = e.currentTarget;
    try {
      const fd = new FormData(form);
      const title = String(fd.get("title") ?? "").trim();
      const description = String(fd.get("description") ?? "").trim();
      const source = String(fd.get("source") ?? "").trim();
      const tagsRaw = String(fd.get("tags") ?? "");
      const approvedForAi = fd.get("approvedForAi") === "on";

      const res = await fetch(`/api/courses/${courseId}/materials`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          type: typeValue,
          description: description || undefined,
          source: source || undefined,
          tags: parseTags(tagsRaw),
          approvedForAi,
        }),
      });

      const raw = await res.text();
      let payload: { error?: string } = {};
      try {
        payload = raw ? (JSON.parse(raw) as { error?: string }) : {};
      } catch {
        toast.error(
          res.status
            ? `Failed to add material (${res.status}). The server did not return JSON.`
            : "Failed to add material."
        );
        return;
      }

      if (res.ok) {
        toast.success("Material added");
        form.reset();
        setTypeValue(MATERIAL_TYPES[0].value);
        setDialogOpen(false);
        queryClient.invalidateQueries({ queryKey: ["course-materials", courseId] });
      } else {
        toast.error(payload.error ?? "Failed to add material");
      }
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Network error — could not reach the server.";
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Course materials"
        description="Curate readings and files so remediation and study plans stay grounded in your content."
      >
        <Button
          className="gap-2 shadow-sm"
          onClick={() => setDialogOpen(true)}
        >
          <Plus className="h-4 w-4" />
          Add material
        </Button>
      </PageHeader>

      {loading ? (
        <Card className="border-border/80">
          <CardContent className="flex items-center justify-center gap-2 py-20 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading materials…
          </CardContent>
        </Card>
      ) : materials.length === 0 ? (
        <Card className="border-border/80 shadow-sm">
          <CardContent className="flex flex-col items-center py-16">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
              <FileText className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="mb-1 text-lg font-medium">No materials yet</h3>
            <p className="mb-6 max-w-md text-center text-sm text-muted-foreground">
              Add syllabi, slides, or links. Tagged items can be prioritized when
              students open remediation plans.
            </p>
            <Button onClick={() => setDialogOpen(true)} className="gap-2">
              <Plus className="h-4 w-4" />
              Add your first material
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {materials.map((m) => {
            const tags = Array.isArray(m.tags)
              ? (m.tags as string[])
              : [];
            return (
              <Card
                key={m.id}
                className="border-border/80 shadow-sm transition-shadow hover:shadow-md"
              >
                <CardContent className="pt-6">
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="text-xs">
                      {formatMaterialType(m.type)}
                    </Badge>
                    {m.approvedForAi && (
                      <Badge variant="outline" className="gap-1 text-xs">
                        <Sparkles className="h-3 w-3" />
                        AI-ready
                      </Badge>
                    )}
                  </div>
                  <h3 className="mb-2 font-semibold leading-snug">{m.title}</h3>
                  {m.description ? (
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {m.description}
                    </p>
                  ) : (
                    <p className="text-sm italic text-muted-foreground">
                      No description
                    </p>
                  )}
                  {m.source && (
                    <p className="mt-2 truncate text-xs text-muted-foreground">
                      {m.source}
                    </p>
                  )}
                  {tags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {tags.map((t) => (
                        <Badge
                          key={t}
                          variant="outline"
                          className="text-xs font-normal"
                        >
                          {t}
                        </Badge>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md" showCloseButton={!submitting}>
          <DialogHeader>
            <DialogTitle>Add course material</DialogTitle>
            <DialogDescription>
              Materials are shared with this course only. Use tags so they are
              easy to match to topics later.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="mat-title">Title</Label>
              <Input
                id="mat-title"
                name="title"
                required
                placeholder="e.g. Week 4 — Cost accounting slides"
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label>Type</Label>
              <Select
                value={typeValue}
                onValueChange={(v) => {
                  if (v) setTypeValue(v);
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MATERIAL_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="mat-desc">Description</Label>
              <Input
                id="mat-desc"
                name="description"
                placeholder="Short summary for students and AI context"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mat-source">Source / URL (optional)</Label>
              <Input
                id="mat-source"
                name="source"
                placeholder="https://… or library call number"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mat-tags">Tags</Label>
              <Input
                id="mat-tags"
                name="tags"
                placeholder="variance, chapter 9, supplemental"
              />
              <p className="text-xs text-muted-foreground">
                Comma-separated keywords.
              </p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="approvedForAi"
                className="size-4 rounded border-input"
              />
              Approved for AI-grounded remediation
            </label>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="gap-2">
                {submitting && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Save material
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
