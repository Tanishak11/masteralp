import type { Metadata } from "next";
import { ProfessorSidebar } from "@/components/layout/professor-sidebar";
import { LazyCommandPalette } from "@/components/layout/lazy-command-palette";
import { PageTransition } from "@/components/layout/page-transition";
import { AtlasMindPanel } from "@/components/atlas-mind/AtlasMindPanel";
import { AtlasMindSilenceProvider } from "@/components/atlas-mind/AtlasMindSilenceContext";
import { CoachMarkProvider } from "@/components/coach-marks/CoachMarkProvider";
import { CelebrationProvider } from "@/components/celebrations/CelebrationProvider";
import { HelpButton } from "@/components/help/HelpButton";
import { OfflineBanner } from "@/components/errors/OfflineBanner";
import { PreferencesBodyClasses } from "@/components/a11y/PreferencesBodyClasses";
import { requirePaid } from "@/lib/auth-paid";
import { requireApproved } from "@/lib/auth-approved";

export const metadata: Metadata = {
  title: "Professor Dashboard",
};

/**
 * UX Wave 6 — Professor layout. Mirrors the student layout's
 * cross-cutting mounts minus MobileBottomTabBar (professor mobile is
 * hamburger-driven from the existing sidebar).
 */
export default async function ProfessorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Approval gate runs FIRST. Pending professors haven't been greenlit yet,
  // so we don't let them hit the billing page and pay for an account that
  // might never get approved. Only after approval does the billing check apply.
  await requireApproved();
  await requirePaid();
  return (
    <CelebrationProvider>
      <AtlasMindSilenceProvider>
        <PreferencesBodyClasses />
        <OfflineBanner />
        <div className="min-h-screen">
          <ProfessorSidebar />
          <main id="main-content" className="pl-0 md:pl-64" role="main">
            <div className="px-4 py-6 md:px-8 md:py-8 max-w-7xl mx-auto">
              <PageTransition>{children}</PageTransition>
            </div>
          </main>
          <LazyCommandPalette />
          <AtlasMindPanel />
          <HelpButton />
          <CoachMarkProvider />
        </div>
      </AtlasMindSilenceProvider>
    </CelebrationProvider>
  );
}
