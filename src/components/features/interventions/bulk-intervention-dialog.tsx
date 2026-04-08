"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, Users, Send } from "lucide-react";
import { toast } from "sonner";

interface Student {
  id: string;
  name: string;
  email: string;
}

interface Course {
  id: string;
  code: string;
  title: string;
  students: Student[];
}

interface Props {
  courses: Course[];
}

export function BulkInterventionDialog({ courses }: Props) {
  const [open, setOpen] = useState(false);
  const [courseId, setCourseId] = useState(courses[0]?.id ?? "");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [type, setType] = useState("GENERAL_MESSAGE");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [filter, setFilter] = useState("");

  const selectedCourse = courses.find((c) => c.id === courseId);
  const students = selectedCourse?.students ?? [];

  const filtered = filter.length >= 2
    ? students.filter(
        (s) =>
          s.name.toLowerCase().includes(filter.toLowerCase()) ||
          s.email.toLowerCase().includes(filter.toLowerCase())
      )
    : students;

  function toggleAll() {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((s) => s.id)));
    }
  }

  function toggle(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  }

  async function handleSend() {
    if (selectedIds.size === 0 || !title.trim() || !message.trim()) return;
    setSending(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/interventions/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentIds: Array.from(selectedIds),
          type,
          title: title.trim(),
          message: message.trim(),
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed");
      }
      const data = await res.json();
      toast.success(`Sent to ${data.created} student${data.created !== 1 ? "s" : ""}`);
      setOpen(false);
      setSelectedIds(new Set());
      setTitle("");
      setMessage("");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to send interventions");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Users className="mr-2 h-3.5 w-3.5" />
        Bulk message
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Send to multiple students</DialogTitle>
            <DialogDescription>
              Send the same intervention to multiple students at once.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {courses.length > 1 && (
              <div className="space-y-2">
                <Label>Course</Label>
                <Select
                  value={courseId}
                  onValueChange={(v) => {
                    if (v) {
                      setCourseId(v);
                      setSelectedIds(new Set());
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {courses.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.code} — {c.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={type} onValueChange={(v) => { if (v) setType(v); }}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="REVIEW_TOPIC">Review topic</SelectItem>
                  <SelectItem value="PRACTICE_CONCEPT">Practice concept</SelectItem>
                  <SelectItem value="OFFICE_HOURS">Office hours</SelectItem>
                  <SelectItem value="GENERAL_MESSAGE">General message</SelectItem>
                  <SelectItem value="NOTE">Note</SelectItem>
                  <SelectItem value="MEETING_REQUEST">Meeting request</SelectItem>
                  <SelectItem value="RESOURCE_SHARE">Resource share</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Title</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Action needed: Review chapter 5"
              />
            </div>

            <div className="space-y-2">
              <Label>Message</Label>
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your message to students..."
                rows={3}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Students ({selectedIds.size} selected)</Label>
                <Button variant="ghost" size="sm" onClick={toggleAll} className="h-7 text-xs">
                  {selectedIds.size === filtered.length ? "Deselect all" : "Select all"}
                </Button>
              </div>
              <Input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter students..."
                className="h-8 text-sm"
              />
              <div className="max-h-40 overflow-y-auto space-y-1 rounded-lg border p-2">
                {filtered.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-2">
                    No students found
                  </p>
                ) : (
                  filtered.map((s) => (
                    <label
                      key={s.id}
                      className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted/50 cursor-pointer"
                    >
                      <Checkbox
                        checked={selectedIds.has(s.id)}
                        onCheckedChange={() => toggle(s.id)}
                      />
                      <span className="truncate">{s.name}</span>
                      <span className="text-xs text-muted-foreground ml-auto truncate">
                        {s.email}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={sending}>
              Cancel
            </Button>
            <Button
              onClick={handleSend}
              disabled={sending || selectedIds.size === 0 || !title.trim() || !message.trim()}
            >
              {sending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-2 h-4 w-4" />
              )}
              Send to {selectedIds.size} student{selectedIds.size !== 1 ? "s" : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
