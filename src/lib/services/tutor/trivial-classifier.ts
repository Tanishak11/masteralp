/**
 * Trivial-message detection for the tutor surfaces.
 *
 * Greetings / acknowledgements / capability probes shouldn't trigger RAG
 * and an LLM call. If we let them through, retrieval returns the top-scored
 * chunks for "hello" (which is whatever is indexed — often unrelated) and
 * the model dutifully "answers" from them. That's how a student says "hi"
 * and gets a wall of text about MIPS loaders.
 *
 * This heuristic is intentionally conservative: it ONLY matches obvious
 * small talk. Any borderline message ("what?", "can you help me") falls
 * through to the real tutor pipeline.
 *
 * Two callers today:
 *   1. The legacy concept-tutor service (re-exported from concept-tutor.ts).
 *   2. The master tutor's streaming route — which short-circuits with the
 *      canned reply instead of spending an LLM call on a greeting.
 */

const GREETING_PATTERNS = [
  /^(hi|hey|hello|hola|yo|sup|howdy|heya)[\s!.?,]*$/i,
  /^(good\s+(morning|afternoon|evening|day))[\s!.?,]*$/i,
  /^(thanks|thank you|thx|ty|cool|nice|great|ok|okay|got it|gotcha)[\s!.?,]*$/i,
  /^(what('s| is) up|wassup)[\s!.?,]*$/i,
];

const CAPABILITY_PATTERNS = [
  /^(what can you do|who are you|help)[\s!.?,]*$/i,
  /^(how (do|does) (this|you) work)[\s!.?,]*$/i,
];

/**
 * Returns a canned reply if `question` is a trivial message (greeting,
 * thanks, capability probe), or null if the question should fall through
 * to the real tutor pipeline.
 */
export function classifyTrivial(question: string): string | null {
  const q = question.trim();
  if (q.length === 0) {
    return "What can I help you with? Ask about a concept, a formula, or a question from your course.";
  }
  if (GREETING_PATTERNS.some((r) => r.test(q))) {
    return "Hey! What can I help you with? Ask me to explain a concept, work through a problem, or quiz you — or click a concept on the map and I'll scope my answers to it.";
  }
  if (CAPABILITY_PATTERNS.some((r) => r.test(q))) {
    return "I can explain concepts from your course, walk through worked examples, or quiz you. I ground my answers in your professor's materials when I can. Try asking about a specific topic or click a concept on the map to focus the conversation.";
  }
  return null;
}
