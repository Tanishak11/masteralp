"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

export function CreateAssignmentForm({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [instructionsText, setInstructionsText] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [mode, setMode] = useState<"GROUP" | "INDIVIDUAL">("GROUP");
  const [groupMode, setGroupMode] = useState<
    "PROFESSOR_CREATED" | "SELF_ASSIGN" | "AUTO_GENERATED"
  >("PROFESSOR_CREATED");
  const [maxGroupSize, setMaxGroupSize] = useState(6);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Title is required");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/professor/courses/${courseId}/assignments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            instructionsText: instructionsText.trim() || undefined,
            dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
            mode,
            groupCreationMode: mode === "GROUP" ? groupMode : null,
            maxGroupSize: mode === "GROUP" ? maxGroupSize : null,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Failed to create assignment");
      }
      toast.success("Assignment created");
      router.push(
        `/professor/courses/${courseId}/assignments/${data.assignment.id}`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <Card>
        <CardContent className="space-y-5 py-6">
          <div className="space-y-1.5">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Hackathon team presentation"
              maxLength={200}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="instructionsText">Instructions (typed)</Label>
            <Textarea
              id="instructionsText"
              value={instructionsText}
              onChange={(e) => setInstructionsText(e.target.value)}
              placeholder="What students should do, what to deliver, etc. You can also upload an instructions PDF after creating."
              rows={6}
            />
            <p className="text-xs text-muted-foreground">
              Markdown is allowed. You can attach an instructions PDF on the next
              page — students see the AI-generated breakdown by default.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="dueAt">Due date (display only)</Label>
              <Input
                id="dueAt"
                type="datetime-local"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Mode</Label>
              <Select
                value={mode}
                onValueChange={(v) => setMode(v as "GROUP" | "INDIVIDUAL")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="GROUP">Group assignment</SelectItem>
                  <SelectItem value="INDIVIDUAL">
                    Individual assignment
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {mode === "GROUP" && (
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>How groups are formed</Label>
                <Select
                  value={groupMode}
                  onValueChange={(v) =>
                    setGroupMode(
                      v as "PROFESSOR_CREATED" | "SELF_ASSIGN" | "AUTO_GENERATED"
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PROFESSOR_CREATED">
                      I&rsquo;ll create groups manually
                    </SelectItem>
                    <SelectItem value="SELF_ASSIGN">
                      Students join with a code
                    </SelectItem>
                    <SelectItem value="AUTO_GENERATED">
                      Auto-generate from enrollment
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="maxGroupSize">Max group size</Label>
                <Input
                  id="maxGroupSize"
                  type="number"
                  min={2}
                  max={20}
                  value={maxGroupSize}
                  onChange={(e) =>
                    setMaxGroupSize(parseInt(e.target.value) || 6)
                  }
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="mt-6 flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            router.push(`/professor/courses/${courseId}/assignments`)
          }
        >
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Creating..." : "Create assignment"}
        </Button>
      </div>
    </form>
  );
}
