import { logger } from "@/lib/logger";
import { getCheapAIProvider } from "@/lib/ai/provider";
import type { AIProvider } from "@/lib/ai/provider";

export type BugPriority = "HIGH" | "MEDIUM" | "LOW";

export interface BugTriageInput {
  title: string;
  description: string;
  pageUrl?: string | null;
  route?: string | null;
  reporterRole?: string | null;
}

export interface BugTriageResult {
  priority: BugPriority;
  category: string;
  summary: string;
  rationale: string;
}

const SYSTEM_PROMPT = `You are an SRE triage assistant for MasterAlp, a higher-education learning platform used by professors and students.

Given a bug report, respond with STRICT JSON — no markdown, no prose outside the JSON:

{
  "priority": "HIGH" | "MEDIUM" | "LOW",
  "category": string,
  "summary": string,
  "rationale": string
}

Priority definitions:
- HIGH: broken auth, data loss, crash-on-load, or any bug that blocks a professor from teaching or an entire class of students from using the app.
- MEDIUM: a broken feature with a known workaround, affects a subset of users, or degrades core flows but the app is still usable.
- LOW: cosmetic issues, copy typos, edge-case UX rough edges, low-traffic pages.

Category is one short kebab-case string: e.g. "ui", "auth", "data", "performance", "ai-quality", "onboarding", "uncategorized".
Summary is one sentence, <= 120 chars.
Rationale is 1-2 sentences explaining why that priority/category.`;

/**
 * Classify a bug report with the configured cheap AI model (typically
 * gpt-4.1-mini / claude-haiku / gemini-flash). Falls back to MEDIUM/uncategorized
 * on any parse or API failure so triage never blocks ingestion.
 */
export async function triageBugReport(
  input: BugTriageInput,
  providerOverride?: AIProvider,
): Promise<BugTriageResult> {
  const provider = providerOverride ?? getCheapAIProvider().provider;

  const userPayload = {
    title: input.title,
    description: input.description,
    pageUrl: input.pageUrl ?? null,
    route: input.route ?? null,
    reporterRole: input.reporterRole ?? null,
  };

  const fallback: BugTriageResult = {
    priority: "MEDIUM",
    category: "uncategorized",
    summary: input.title.slice(0, 120),
    rationale: "Auto-triage unavailable; defaulted to MEDIUM for human review.",
  };

  try {
    const raw = await provider.generateText({
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Bug report:\n${JSON.stringify(userPayload, null, 2)}` },
      ],
      maxTokens: 400,
      json: true,
    });

    if (!raw) return fallback;

    const parsed = safeParseJSON(raw);
    if (!parsed) {
      logger.warn("Bug triage: non-JSON response", { sample: raw.slice(0, 200) });
      return fallback;
    }

    const result = normalizeResult(parsed);
    if (!result) {
      logger.warn("Bug triage: response missing required fields", { parsed });
      return fallback;
    }

    return result;
  } catch (err) {
    logger.error("Bug triage failed", { error: err instanceof Error ? err.message : String(err) });
    return fallback;
  }
}

function safeParseJSON(text: string): unknown {
  // Some providers wrap JSON in ```json fences; strip them.
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // Last-ditch: find first { ... } block
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

const VALID_PRIORITIES = new Set<BugPriority>(["HIGH", "MEDIUM", "LOW"]);

function normalizeResult(parsed: unknown): BugTriageResult | null {
  if (!parsed || typeof parsed !== "object") return null;
  const p = parsed as Record<string, unknown>;

  const priorityRaw = typeof p.priority === "string" ? p.priority.toUpperCase() : null;
  if (!priorityRaw || !VALID_PRIORITIES.has(priorityRaw as BugPriority)) return null;

  const category = typeof p.category === "string" && p.category.length > 0 ? p.category.slice(0, 64) : "uncategorized";
  const summary = typeof p.summary === "string" && p.summary.length > 0 ? p.summary.slice(0, 200) : "";
  const rationale = typeof p.rationale === "string" ? p.rationale.slice(0, 1000) : "";

  if (!summary) return null;

  return {
    priority: priorityRaw as BugPriority,
    category,
    summary,
    rationale,
  };
}
