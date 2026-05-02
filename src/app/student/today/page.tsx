import { YesterdayCard } from "@/components/today/YesterdayCard";
import { TodayActionCard } from "@/components/today/TodayActionCard";
import { HorizonCard } from "@/components/today/HorizonCard";
import { PreLectureBanner } from "@/components/today/PreLectureBanner";

/**
 * /student/today — Phase 17 (P17/1 + P17/2 + P17/3 + P17/4).
 *
 * The daily front door above Path. Stack:
 *   - PreLectureBanner    (P17/4) — only renders when a lecture is ≤ 6h away
 *   - YesterdayCard       (P17/1) — most recent completed session recap
 *                                   + cross-course streak chip (P17/4)
 *   - TodayActionCard     (P17/2) — current path-plan hero action
 *   - HorizonCard         (P17/3) — next 5 upcoming syllabus key-dates
 */
export default function TodayPage() {
  const today = new Date();
  const dateLine = today.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-8">
        <p className="text-sm font-semibold tracking-tight text-ink">
          {dateLine}
        </p>
      </header>

      <PreLectureBanner />

      <div className="space-y-6">
        <YesterdayCard />
        <TodayActionCard />
        <HorizonCard />
      </div>
    </main>
  );
}
