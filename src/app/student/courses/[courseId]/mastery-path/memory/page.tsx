import { redirect } from "next/navigation";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Legacy /mastery-path/memory route.
 *
 * The agent-memory editor now lives inside the Coach tab — single
 * surface for "what Atlas knows about you" (patterns + memory CRUD).
 * This route stays for backwards compat with bookmarks and inline
 * links, redirecting on the server side.
 */
export default async function MemoryPage({ params }: Props) {
  const { courseId } = await params;
  redirect(`/student/courses/${courseId}/mastery-path/coach`);
}
