/**
 * Phase 18 — language → adapter mapping.
 *
 * Adding a new language is one new file under src/lib/sandbox/<lang>.ts
 * (implementing `LanguageAdapter`) plus one line here. The runtime
 * dispatches on `Question.sandboxConfig.language` (a string union
 * declared in src/lib/types/sandbox.ts) which must stay in sync with
 * this map.
 */

import type { SandboxLanguage } from "@/lib/types/sandbox";
import type { LanguageAdapter } from "./types";
import { pythonAdapter } from "./python";
import { javascriptAdapter } from "./javascript";

export const ADAPTERS: Record<SandboxLanguage, LanguageAdapter> = {
  python: pythonAdapter,
  javascript: javascriptAdapter,
};

export function getAdapter(language: SandboxLanguage): LanguageAdapter {
  const adapter = ADAPTERS[language];
  if (!adapter) {
    // Unreachable while SUPPORTED_LANGUAGES and ADAPTERS stay in sync.
    throw new Error(`No sandbox adapter registered for language: ${language}`);
  }
  return adapter;
}
