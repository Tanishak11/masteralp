import { notFound, redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { TabNav } from "@/components/features/mastery-path/shell/TabNav";

export default async function MasteryPathLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ courseId: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { courseId } = await params;
  const enrollment = await db.enrollment.findUnique({
    where: { courseId_studentId: { courseId, studentId: session.user.id } },
    select: { courseId: true },
  });
  if (!enrollment) notFound();

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6">
      <TabNav courseId={courseId} />
      <div className="mt-6">{children}</div>
    </div>
  );
}
