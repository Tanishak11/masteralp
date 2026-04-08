import { StudyPlanNav } from "@/components/features/study-plan/study-plan-nav";

export default function StudyPlanLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div>
      <StudyPlanNav />
      {children}
    </div>
  );
}
