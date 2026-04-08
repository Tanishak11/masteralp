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
    <div className="min-h-screen">
      <StudentSidebar />
      <main id="main-content" className="pl-0 md:pl-64">
        <div className="px-4 py-6 md:px-8 md:py-8 max-w-7xl mx-auto">
          <PageTransition>{children}</PageTransition>
        </div>
      </main>
      <LazyCommandPalette />
    </div>
  );
}
