import type { Metadata } from "next";
import { StudentSidebar } from "@/components/layout/student-sidebar";
import { LazyCommandPalette } from "@/components/layout/lazy-command-palette";
import { PageTransition } from "@/components/layout/page-transition";

export const metadata: Metadata = {
  title: "Student Dashboard",
};

export default function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <StudentSidebar />
      <main id="main-content" className="pl-0 md:pl-64">
        <div className="px-4 py-8 md:px-10 md:py-10 max-w-6xl mx-auto">
          <PageTransition>{children}</PageTransition>
        </div>
      </main>
      <LazyCommandPalette />
    </div>
  );
}
