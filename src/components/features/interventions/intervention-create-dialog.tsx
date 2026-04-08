"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
import { useRouter } from "next/navigation";
import { Plus, Loader2 } from "lucide-react";

interface Student {
  id: string;
  name: string;
  email: string;
}

interface Course {
  id: string;
  title: string;
  code: string;
  enrollments: { student: Student }[];
}

interface Props {
  courses: Course[];
}

const INTERVENTION_TYPES = [
  { value: "REVIEW_TOPIC", label: "Review Topic" },
  { value: "PRACTICE_CONCEPT", label: "Practice Concept" },
  { value: "OFFICE_HOURS", label: "Suggest Office Hours" },
  { value: "GENERAL_MESSAGE", label: "General Message" },
];

export function InterventionCreateDialog({ courses }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [courseId, setCourseId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [type, setType] = useState("GENERAL_MESSAGE");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");

  const selectedCourse = courses.find((c) => c.id === courseId);
  const students = selectedCourse?.enrollments.map((e) => e.student) ?? [];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!courseId || !studentId || !title.trim()) return;

    setLoading(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/interventions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId, type, title, message }),
      });

      if (!res.ok) throw new Error("Failed");
      toast.success("Intervention sent");
      setOpen(false);
      setCourseId("");
      setStudentId("");
      setType("GENERAL_MESSAGE");
      setTitle("");
      setMessage("");
      router.refresh();
    } catch {
      toast.error("Failed to create intervention");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
      >
        <Plus className="h-4 w-4" />
        New intervention
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create intervention</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="course">Course</Label>
            <Select value={courseId} onValueChange={(v) => { setCourseId(v ?? ""); setStudentId(""); }}>
              <SelectTrigger id="course">
                <SelectValue placeholder="Select course" />
              </SelectTrigger>
              <SelectContent>
                {courses.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.code} &mdash; {c.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="student">Student</Label>
            <Select value={studentId} onValueChange={(v) => setStudentId(v ?? "")} disabled={!courseId}>
              <SelectTrigger id="student">
                <SelectValue placeholder={courseId ? "Select student" : "Choose a course first"} />
              </SelectTrigger>
              <SelectContent>
                {students.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} ({s.email})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="type">Type</Label>
            <Select value={type} onValueChange={(v) => setType(v ?? "GENERAL_MESSAGE")}>
              <SelectTrigger id="type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INTERVENTION_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Review Chapter 4 on Pointers"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="message">Message (optional)</Label>
            <Textarea
              id="message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Add context or instructions for the student…"
              rows={3}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading || !courseId || !studentId || !title.trim()}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Send
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
