import { ProfessorSidebar } from "@/components/layout/professor-sidebar";

export default function ProfessorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <ProfessorSidebar />
      <main className="pl-64">
        <div className="px-8 py-8 max-w-7xl mx-auto">{children}</div>
      </main>
    </div>
  );
}
