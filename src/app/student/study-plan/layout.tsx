"use client";

import { usePathname } from "next/navigation";
import { StudyPlanNav } from "@/components/features/study-plan/study-plan-nav";

/**
 * Mastery Path layout.
 *
 * The root `/student/study-plan` page now owns its own header + tab system
 * (the MasteryPathShell) and needs the full viewport width to render its
 * 8-tab command center. Sub-routes under this segment (/focus, /practice,
 * /insights, /progress, /study, /session/...) keep their original compact
 * 720px-column layout and the legacy StudyPlanNav for continuity.
 */
export default function StudyPlanLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isRoot = pathname === "/student/study-plan";

  if (isRoot) {
    return <div className="mx-auto w-full max-w-[1400px]">{children}</div>;
  }

  return (
    <div className="mx-auto max-w-[720px]">
      <StudyPlanNav />
      {children}
    </div>
  );
}
