/**
 * UX Wave 6 — Inline help content.
 *
 * Single source of truth for the V1 help sheet. Keys map to i18n
 * namespaces so we can localize without touching this file. The
 * "Ask Atlas about Atlas" path lives in the help sheet but uses the
 * read-only docs corpus rather than a real tutor session.
 */

export interface HelpTopic {
  id: string;
  title: string;
  body: string;
  /** Where to send the user if they want more. */
  cta?: { label: string; href: string };
}

export interface KeyboardShortcut {
  combo: string;
  description: string;
  scope: "global" | "session" | "tutor" | "path";
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "what-is-atlas",
    title: "What is Atlas?",
    body: "Atlas is a council of fourteen specialized agents that collaborate to teach you. A strategist plans your week, an examiner picks the next question, a verifier double-checks every answer. You'll always see why I made a choice.",
  },
  {
    id: "how-does-mastery-work",
    title: "How does mastery work?",
    body: "Atlas tracks the probability you'd answer correctly under different conditions (BKT + IRT). Concepts move from learning → practicing → mastered as the model's confidence grows. The mountain visualizes that journey.",
  },
  {
    id: "what-can-i-pause",
    title: "Can I pause Atlas?",
    body: "Yes — Settings → Privacy has a Pause Atlas toggle that stops the planning loop and silences nudges. Your data stays put; nothing new is generated until you turn it back on.",
    cta: { label: "Open privacy settings", href: "/student/settings/privacy" },
  },
  {
    id: "data-i-can-export",
    title: "What data can I export?",
    body: "Settings → Data has a Download Everything button that produces a JSON file with your profile, enrollments, sessions, mastery state, and tutor history. You can also delete your account with a 7-day cooling-off period.",
    cta: { label: "Open data settings", href: "/student/settings/data" },
  },
  {
    id: "where-is-my-mountain",
    title: "Where is my mountain?",
    body: "It's the path page in your course. Each course has its own mountain — landmarks are concepts, the flag is where you are.",
  },
  {
    id: "why-three-reasons",
    title: "Why does Atlas show me 'three reasons'?",
    body: "Every recommendation Atlas makes shows the top three signals it weighed — recency, prerequisite gaps, exam pressure. The Director keeps full reasoning available; tap 'Why this today?' to see it.",
  },
];

export const KEYBOARD_SHORTCUTS: KeyboardShortcut[] = [
  { combo: "⌘ K", description: "Open command palette", scope: "global" },
  { combo: "⌘ /", description: "Open help", scope: "global" },
  { combo: "G then T", description: "Go to Today", scope: "global" },
  { combo: "G then P", description: "Go to Path", scope: "global" },
  { combo: "G then I", description: "Go to Inbox", scope: "global" },
  { combo: "G then S", description: "Go to Skills", scope: "global" },
  { combo: "Space", description: "Submit answer", scope: "session" },
  { combo: "1 – 5", description: "Set confidence", scope: "session" },
  { combo: "F", description: "Toggle focus mode", scope: "session" },
  { combo: "?", description: "Show shortcuts", scope: "global" },
];
