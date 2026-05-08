import type { Metadata } from "next";
import { StudentSidebar } from "@/components/layout/student-sidebar";
import { LazyCommandPalette } from "@/components/layout/lazy-command-palette";
import { PageTransition } from "@/components/layout/page-transition";
import { AtlasMindPanel } from "@/components/atlas-mind/AtlasMindPanel";
import { AtlasMindSilenceProvider } from "@/components/atlas-mind/AtlasMindSilenceContext";
import { MobileBottomTabBar } from "@/components/layout/MobileBottomTabBar";
import { CoachMarkProvider } from "@/components/coach-marks/CoachMarkProvider";
import { CelebrationProvider } from "@/components/celebrations/CelebrationProvider";
import { HelpButton } from "@/components/help/HelpButton";
import { OfflineBanner } from "@/components/errors/OfflineBanner";
import { PreferencesBodyClasses } from "@/components/a11y/PreferencesBodyClasses";
import { FocusBeacon } from "@/components/observability/FocusBeacon";
import { requirePaid } from "@/lib/auth-paid";

export const metadata: Metadata = {
  title: "Student Dashboard",
};

/**
 * UX Wave 6 — Student layout extended with the cross-cutting UI mounts:
 *  - PreferencesBodyClasses applies dyslexia / reduced-motion / font-size
 *    classes onto <html> from the user's preferences.
 *  - CelebrationProvider + CoachMarkProvider are global singletons so any
 *    surface can call useCelebrate() / useCoachMark().
 *  - MobileBottomTabBar replaces the sidebar at <md.
 *  - HelpButton + OfflineBanner sit above other floating chrome.
 */
export default async function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePaid();
  return (
    <CelebrationProvider>
      <AtlasMindSilenceProvider>
        <PreferencesBodyClasses />
        <OfflineBanner />
        <div className="min-h-screen bg-background">
          <StudentSidebar />
          <main
            id="main-content"
            className="pl-0 md:pl-64 pb-24 md:pb-0"
            role="main"
          >
            <div className="px-4 py-8 md:px-10 md:py-10 max-w-6xl mx-auto">
              <PageTransition>{children}</PageTransition>
            </div>
          </main>
          <LazyCommandPalette />
          <AtlasMindPanel />
          <HelpButton />
          <MobileBottomTabBar />
          <CoachMarkProvider />
          <FocusBeacon />
        </div>
      </AtlasMindSilenceProvider>
    </CelebrationProvider>
  );
}
