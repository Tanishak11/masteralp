import { EmptyState } from "@/components/layout/empty-state";

/** UX Wave 6 — No courses joined yet. */
export function NoCourses({ joinHref = "/student/courses" }: { joinHref?: string }) {
  return (
    <EmptyState
      mascot="lost"
      title="No courses yet"
      description="Once you join or create one, your missions will live here."
      action={{ label: "Browse courses", href: joinHref }}
    />
  );
}
