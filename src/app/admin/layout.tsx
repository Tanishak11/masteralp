import type { Metadata } from "next";
import { AdminSidebar } from "@/components/layout/admin-sidebar";
import { Toaster } from "@/components/ui/sonner";
import { BugReportButton } from "@/components/features/bugs/bug-report-button";

export const metadata: Metadata = {
  title: "Admin Dashboard",
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen">
      <AdminSidebar />
      <main id="main-content" className="flex-1 ml-64 px-8 py-8">{children}</main>
      <Toaster />
      <BugReportButton />
    </div>
  );
}
