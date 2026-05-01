import OpenAI from "openai";

/**
 * Phase 20 — Modal-hosted Atlas-Edu-LM client.
 *
 * Modal's vLLM serving image exposes an OpenAI-compatible HTTP surface, so
 * the adapter is just a second `OpenAI` instance pointed at a different
 * `baseURL`. The orchestrator's tool-call parsing, schema validation, and
 * memory injection are all unchanged when this client is the one running
 * the chat completion.
 *
 * Singleton per (apiKey, baseURL) — Node's `globalThis` keeps it warm
 * across HMR reloads in dev. A second cached client is keyed on the
 * per-version `modalEndpoint` override stored on `AtlasEduModelVersion`,
 * so shadow-eval can hit a v1.1 candidate without flipping the global env.
 */

const globalForModal = globalThis as unknown as {
  modalAtlasEdu?: OpenAI;
  modalAtlasEduOverrides?: Map<string, OpenAI>;
};

export function getModalClient(): OpenAI {
  if (!globalForModal.modalAtlasEdu) {
    const apiKey = process.env.MODAL_API_KEY;
    const baseURL = process.env.MODAL_ATLAS_EDU_ENDPOINT;
    if (!apiKey || !baseURL) {
      throw new Error(
        "Atlas-Edu-LM Modal client not configured: set MODAL_API_KEY and MODAL_ATLAS_EDU_ENDPOINT.",
      );
    }
    globalForModal.modalAtlasEdu = new OpenAI({ apiKey, baseURL });
  }
  return globalForModal.modalAtlasEdu;
}

/**
 * Build a Modal client pointed at a per-version endpoint. Used by shadow
 * eval so a v1.1 candidate can be evaluated alongside the live v1 without
 * flipping the global `MODAL_ATLAS_EDU_ENDPOINT`.
 */
export function getModalClientForEndpoint(baseURL: string): OpenAI {
  if (!globalForModal.modalAtlasEduOverrides) {
    globalForModal.modalAtlasEduOverrides = new Map();
  }
  const cached = globalForModal.modalAtlasEduOverrides.get(baseURL);
  if (cached) return cached;
  const apiKey = process.env.MODAL_API_KEY;
  if (!apiKey) {
    throw new Error("Atlas-Edu-LM Modal client not configured: set MODAL_API_KEY.");
  }
  const client = new OpenAI({ apiKey, baseURL });
  globalForModal.modalAtlasEduOverrides.set(baseURL, client);
  return client;
}
