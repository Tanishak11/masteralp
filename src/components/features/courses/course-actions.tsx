"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface Props {
  courseId: string;
}

export function DuplicateCourseButton({ courseId }: Props) {
  const [loading, setLoading] = useState(false);
  const [showDialog, setShowDialog] = useState(false);
  const router = useRouter();

  async function handleDuplicate() {
    setLoading(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/duplicate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error("Failed");
      const { course } = await res.json();
      toast.success("Course duplicated");
      router.push(`/professor/courses/${course.id}`);
    } catch {
      toast.error("Failed to duplicate course");
    } finally {
      setLoading(false);
      setShowDialog(false);
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setShowDialog(true)}
        disabled={loading}
      >
        <Copy className="mr-2 h-3.5 w-3.5" />
        Duplicate course
      </Button>

      <AlertDialog open={showDialog} onOpenChange={setShowDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Duplicate this course?</AlertDialogTitle>
            <AlertDialogDescription>
              This will create a copy of the course with all topics, concepts,
              chapters, and learning objectives. Assessments and student data
              will not be copied.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loading}>Cancel</AlertDialogCancel>
            <Button onClick={handleDuplicate} disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Duplicate
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
