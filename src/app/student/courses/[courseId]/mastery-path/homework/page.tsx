import { redirect } from "next/navigation";

type Props = { params: Promise<{ courseId: string }> };

/**
 * Legacy standalone /homework route.
 *
 * The homework photo+step analyzer now lives inside the Tutor tab as
 * the Homework mode (`/mastery-path/tutor/homework`) — single source
 * of truth, alongside the other tutor modes. This route stays for
 * backwards-compat with bookmarks and inline links, redirecting on
 * the server side.
 */
export default async function HomeworkPage({ params }: Props) {
  const { courseId } = await params;
  redirect(`/student/courses/${courseId}/mastery-path/tutor/homework`);
}
