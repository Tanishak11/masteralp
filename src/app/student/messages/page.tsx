"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/page-header";
import { InterventionInbox } from "@/components/features/interventions/intervention-inbox";
import { StudentMessageDialog } from "@/components/features/interventions/student-message-dialog";
import { Loader2 } from "lucide-react";

interface Intervention {
  id: string;
  type: string;
  title: string;
  message: string | null;
  status: string;
  createdAt: string;
  teacher: { name: string };
  course: { title: string; code: string };
}

interface EnrolledCourse {
  id: string;
  title: string;
  code: string;
  professor: { name: string };
}

export default function StudentMessagesPage() {
  const queryClient = useQueryClient();
  const { data: interventions = [], isLoading: loading } = useQuery<Intervention[]>({
    queryKey: ["student-interventions"],
    queryFn: async () => {
      const res = await fetch("/api/student/interventions");
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: courses = [] } = useQuery<EnrolledCourse[]>({
    queryKey: ["student-enrolled-courses"],
    queryFn: async () => {
      const res = await fetch("/api/student/interventions/courses");
      if (!res.ok) return [];
      return res.json();
    },
  });

  function handleRefresh() {
    queryClient.invalidateQueries({ queryKey: ["student-interventions"] });
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Messages"
        description="Guidance and recommendations from your professors."
      >
        {courses.length > 0 && (
          <StudentMessageDialog courses={courses} onSent={handleRefresh} />
        )}
      </PageHeader>
      <InterventionInbox
        interventions={interventions}
        onAcknowledge={handleRefresh}
      />
    </div>
  );
}
