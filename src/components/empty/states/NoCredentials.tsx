import { EmptyState } from "@/components/layout/empty-state";

/** UX Wave 6 — No earned credentials yet. */
export function NoCredentials({ pathHref }: { pathHref?: string }) {
  return (
    <EmptyState
      mascot="climbing"
      title="No credentials yet"
      description="Earn one by completing a mastery threshold or finishing a course. Atlas will notify you the moment one's eligible to claim."
      action={pathHref ? { label: "See what's next", href: pathHref } : undefined}
      bordered
    />
  );
}
