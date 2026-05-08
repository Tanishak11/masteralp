/**
 * UX Wave 8 — /demo fixture data.
 *
 * Canned content for the logged-out interactive sandbox. Atlas does
 * NOT call any LLM during the demo — every line below is pre-written
 * so visitors get a deterministic experience and we don't burn tokens
 * on marketing traffic.
 *
 * Fake course: CS 47 "Big-O & Recursion" (mirroring the real CS 47
 * pilot context).
 */

export const DEMO_COURSE = {
  code: "CS 47",
  title: "Big-O & Recursion",
  professor: "Prof. Paravastu",
  topic: "Recursion vs. iteration trade-offs",
};

export const DEMO_QUESTION = {
  prompt:
    "Which of the following best describes when recursion provides a clearer solution than iteration?",
  options: [
    {
      key: "A",
      text: "When the problem can be naturally divided into smaller subproblems of the same kind.",
      correct: true,
    },
    {
      key: "B",
      text: "When you need maximum runtime performance.",
      correct: false,
    },
    {
      key: "C",
      text: "When the input is always small.",
      correct: false,
    },
    {
      key: "D",
      text: "When you want to use less memory.",
      correct: false,
    },
  ],
  rationale:
    "Recursion shines when the problem decomposes into self-similar subproblems — tree traversal, divide-and-conquer, etc. It often costs more memory than iteration (call stack), so the win is clarity, not speed.",
};

export const DEMO_REFLECTION_PROMPT =
  "In your own words, when would you reach for recursion over a loop?";

export const DEMO_FAKE_ATLAS_ACTIVITY: ReadonlyArray<{
  id: string;
  agent: string;
  agentLabel: string;
  summary: string;
  ts: string;
}> = [
  {
    id: "demo:strategist:1",
    agent: "strategist",
    agentLabel: "Strategist",
    summary:
      "Today's plan: warm up on Big-O recall, then drill recursion-vs-iteration. Hold memoization for tomorrow.",
    ts: new Date(Date.now() - 90_000).toISOString(),
  },
  {
    id: "demo:examiner:1",
    agent: "examiner",
    agentLabel: "Examiner",
    summary:
      "Picking a multiple-choice on recursion clarity — 4 plausible options, one strict win on 'natural decomposition.'",
    ts: new Date(Date.now() - 60_000).toISOString(),
  },
  {
    id: "demo:verifier:1",
    agent: "verifier",
    agentLabel: "Verifier",
    summary: "Cross-checking the rationale against the rubric. Looks clean — passing.",
    ts: new Date(Date.now() - 30_000).toISOString(),
  },
];

export const DEMO_COMPLETE_REASONS = [
  "You correctly identified that decomposition is the clarity signal.",
  "Your reflection mentioned 'tree traversal' — that's exactly the canonical example.",
  "Mastery on recursion ticked from 0.62 → 0.74. Memoization unlocks tomorrow.",
];
