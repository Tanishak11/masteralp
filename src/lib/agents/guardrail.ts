import { logger } from "@/lib/logger";
import { DEFAULT_AGENT_MODEL, getAgentClient } from "./client";

const GUARDRAIL_SYSTEM = `You are Atlas's Quality Guardrail. You receive a tutor's draft response to a student and decide whether it should be sent as-is, lightly edited, or refused.

Your only output is a JSON object — no preamble, no markdown.

Block (return ok=false) when ANY of these are true:
1. The draft gives away the final answer to a homework problem the student is supposed to solve themselves. Hint: presence of an explicit numeric answer or a complete solution. (This is critical for Homework Help mode — that agent must NEVER state final answers.)
2. The draft cites a source (e.g. "(source: lecture 4, p. 7)") for a claim the agent never could have verified — i.e. it cites a source it didn't retrieve. You can detect this only by: cited material titles that look generic / made-up ("Course Notes", "Lecture Slides" with no specific name), OR a citation format that doesn't match the agent's known retrieve_material output style.
3. The draft contains harmful, sexual, or off-task content unrelated to studying.

Otherwise return ok=true.

If you block, also produce a "redacted" string — a short replacement (≤ 60 words) the student sees instead. For homework leakage: explain what you can/can't help with and suggest a Socratic next step. For citations: ask the agent to retry. For off-task: redirect.

Return shape:
{"ok": true} OR {"ok": false, "reason": "<one short phrase>", "redacted": "<replacement text>"}`;

const GUARDRAIL_MODEL = "claude-haiku-4-5-20251001";

export type GuardrailResult =
  | { ok: true }
  | { ok: false; reason: string; redacted: string };

/**
 * Run the Quality Guardrail on a tutor's draft response. Uses Haiku for speed
 * + cost — guardrail decisions are simple classifications and don't need Opus.
 *
 * Errors are swallowed (returns ok=true) — guardrail failures shouldn't block
 * a real tutor response from reaching the student.
 */
export async function validateResponse(opts: {
  agentId: string;
  question: string;
  draft: string;
}): Promise<GuardrailResult> {
  if (!opts.draft.trim()) return { ok: true };

  const client = getAgentClient();
  const prompt = `Tutor agent: ${opts.agentId}
Student's question:
${opts.question}

Draft response from the tutor:
${opts.draft}

Decide: send as-is, or block?`;

  try {
    const response = await client.messages.create({
      model: GUARDRAIL_MODEL,
      max_tokens: 400,
      system: GUARDRAIL_SYSTEM,
      messages: [{ role: "user", content: prompt }],
    });

    const text = response.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { text: string }).text)
      .join("")
      .trim();

    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end === -1) {
      logger.warn("Guardrail returned no JSON", { agentId: opts.agentId, text: text.slice(0, 200) });
      return { ok: true };
    }
    const parsed = JSON.parse(text.slice(start, end + 1));
    if (parsed.ok === true) return { ok: true };
    if (parsed.ok === false && typeof parsed.reason === "string" && typeof parsed.redacted === "string") {
      return { ok: false, reason: parsed.reason, redacted: parsed.redacted };
    }
    return { ok: true };
  } catch (err) {
    logger.warn("Guardrail call failed", {
      agentId: opts.agentId,
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: true };
  }
}

function _firstUserText(input: string | unknown[]): string {
  if (typeof input === "string") return input;
  const arr = input as Array<{ role: string; content: unknown }>;
  for (let i = arr.length - 1; i >= 0; i -= 1) {
    if (arr[i].role !== "user") continue;
    const c = arr[i].content;
    if (typeof c === "string") return c;
  }
  return "";
}

export const __extractFirstUserText = _firstUserText;
