"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Plus, Users, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface Enrollment {
  id: string;
  student: { id: string; name: string; email: string };
  enrolledAt: string;
}

export default function CourseStudentsPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [email, setEmail] = useState("");
  const [adding, setAdding] = useState(false);

  const fetchStudents = useCallback(async () => {
    const res = await fetch(`/api/courses/${courseId}/students`);
    if (res.ok) {
      const data = await res.json();
      setEnrollments(data.enrollments);
    }
    setLoading(false);
  }, [courseId]);

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  async function handleEnroll(e: React.FormEvent) {
    e.preventDefault();
    setAdding(true);

    const res = await fetch(`/api/courses/${courseId}/students`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });

    if (res.ok) {
      toast.success("Student enrolled");
      setEmail("");
      setShowAdd(false);
      fetchStudents();
    } else {
      const data = await res.json();
      toast.error(data.error || "Failed to enroll student");
    }
    setAdding(false);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-semibold">Students</h2>
          <p className="text-sm text-muted-foreground">
            {enrollments.length} enrolled
          </p>
        </div>
        <Button onClick={() => setShowAdd(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Enroll Student
        </Button>
      </div>

      {enrollments.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16">
            <div className="h-12 w-12 rounded-xl bg-zinc-100 flex items-center justify-center mb-4">
              <Users className="h-6 w-6 text-zinc-400" />
            </div>
            <h3 className="font-medium mb-1">No students enrolled</h3>
            <p className="text-sm text-muted-foreground mb-4">
              Add students by their email address.
            </p>
            <Button onClick={() => setShowAdd(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Enroll student
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="divide-y pt-2">
            {enrollments.map((e) => (
              <div key={e.id} className="flex items-center gap-3 py-3">
                <Avatar className="h-9 w-9">
                  <AvatarFallback className="text-xs">
                    {e.student.name
                      .split(" ")
                      .map((n) => n[0])
                      .join("")
                      .toUpperCase()
                      .slice(0, 2)}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1">
                  <p className="text-sm font-medium">{e.student.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {e.student.email}
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  Enrolled {new Date(e.enrolledAt).toLocaleDateString()}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enroll a student</DialogTitle>
            <DialogDescription>
              Enter the student&apos;s email. They must have a registered Atlas account.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEnroll} className="space-y-4">
            <div className="space-y-2">
              <Label>Student email</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@university.edu"
                required
                autoFocus
                className="h-11"
              />
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="ghost" type="button" onClick={() => setShowAdd(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={adding}>
                {adding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Enroll
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
