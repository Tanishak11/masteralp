import type { MascotPose } from "@/components/mascot/AtlasMascot";

/**
 * UX Wave 6 — Coach-mark tour registry.
 *
 * Declarative list of every coach mark in the app. Each entry binds an
 * id → route prefix → DOM anchor selector → mascot pose → copy. The
 * <CoachMarkProvider> reads this on mount and shows the first mark
 * whose route matches and whose id isn't in the user's dismissed list.
 *
 * Adding a new coach mark = add an entry here. The harness handles
 * ordering (first-match-wins on the current route), focus management,
 * positioning, and the persistent dismissal write.
 */

export interface CoachMarkDef {
  id: string;
  /** Route prefix this mark applies to. Matched as a string startsWith. */
  route: string;
  /** Optional CSS selector to anchor the bubble. If absent, mark
   * appears as a centered welcome card. */
  anchor?: string;
  /** Where to position the bubble relative to the anchor. */
  side?: "top" | "bottom" | "left" | "right";
  mascot: MascotPose;
  title: string;
  /** Streamed body line. Keep one or two short sentences. */
  body: string;
}

export const COACH_MARKS: CoachMarkDef[] = [
  {
    id: "today-hero-v1",
    route: "/student/courses/",
    anchor: "[data-coach-mark='today-hero']",
    side: "bottom",
    mascot: "encouraging",
    title: "This is your today.",
    body: "I picked one mission for you to start with. The reasons are right under it — tap if you want to know why I chose it.",
  },
  {
    id: "today-mountain-v1",
    route: "/student/courses/",
    anchor: "[data-coach-mark='today-mountain']",
    side: "top",
    mascot: "climbing",
    title: "Your mountain.",
    body: "Each landmark is a concept. The flag is where you are; the lit lanterns are what you've already mastered.",
  },
  {
    id: "path-week-strip-v1",
    route: "/mastery-path/path",
    anchor: "[data-coach-mark='path-week-strip']",
    side: "bottom",
    mascot: "thinking",
    title: "Your week at a glance.",
    body: "I plan in weekly chunks — close one and the next opens. Long-press a chunk to reorder it.",
  },
  {
    id: "tutor-mode-pills-v1",
    route: "/mastery-path/tutor",
    anchor: "[data-coach-mark='tutor-mode-pills']",
    side: "bottom",
    mascot: "thinking",
    title: "Pick how I help.",
    body: "Auto reads what you need; the others let you ask for a specific kind of help.",
  },
  {
    id: "skills-constellation-v1",
    route: "/student/skills",
    anchor: "[data-coach-mark='skills-constellation']",
    side: "right",
    mascot: "focused",
    title: "Your skill universe.",
    body: "Stars cluster by domain. Brighter = stronger; warmer = practiced more recently. Drag to pan, scroll to zoom.",
  },
  {
    id: "inbox-snooze-v1",
    route: "/student/inbox",
    anchor: "[data-coach-mark='inbox-snooze']",
    side: "left",
    mascot: "encouraging",
    title: "Snooze, don't dismiss.",
    body: "If now's not the moment, snooze it for tomorrow morning or after your next session. I'll bring it back.",
  },
  {
    id: "settings-privacy-v1",
    route: "/student/settings",
    anchor: "[data-coach-mark='settings-privacy']",
    side: "right",
    mascot: "thinking",
    title: "You're in control.",
    body: "Pause Atlas at any time and I'll stop the planning loop. Your data is preserved; nothing new is generated.",
  },
  {
    id: "professor-intelligence-v1",
    route: "/professor/intelligence",
    anchor: "[data-coach-mark='professor-intelligence']",
    side: "bottom",
    mascot: "thinking",
    title: "Class Brain.",
    body: "Each tile shows where the cohort is wobbling. Tap a tile to drill into the students whose mastery is sliding.",
  },
];

export function findCoachMarkForRoute(
  pathname: string,
  dismissed: readonly string[],
): CoachMarkDef | undefined {
  return COACH_MARKS.find(
    (mark) => pathname.includes(mark.route) && !dismissed.includes(mark.id),
  );
}
