import { StudyPlanNav } from "@/components/features/study-plan/study-plan-nav";

export default function StudyPlanLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[720px]">
      <StudyPlanNav />
      {children}
    </div>
  );
}
