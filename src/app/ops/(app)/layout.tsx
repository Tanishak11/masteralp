import type { Metadata } from "next";
import { OpsSidebar } from "@/components/layout/ops-sidebar";
import { Toaster } from "@/components/ui/sonner";
import { requireOpsStaff } from "@/lib/auth-ops";

export const metadata: Metadata = {
  title: "MasterAlp /ops",
  robots: { index: false, follow: false },
};

export default async function OpsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Role gate. Any non-MASTERALP_STAFF user lands on / instead.
  await requireOpsStaff();

  return (
    <div className="flex min-h-screen">
      <OpsSidebar />
      <main id="main-content" className="flex-1 ml-64 px-8 py-8">
        {children}
      </main>
      <Toaster />
    </div>
  );
}
