/**
 * Phase 18 — public re-exports for the sandbox abstraction.
 */

export { runStudentCode } from "./code";
export type { RunStudentCodeArgs } from "./code";
export { checkSymbolicEquality } from "./math";
export type { CheckSymbolicEqualityArgs } from "./math";
export { checkProofRender, extractLatexBlocks } from "./proof";
export {
  runInSandbox,
  acquireSandbox,
  SandboxUnavailableError,
  SANDBOX_COST_PER_RUN_USD,
} from "./e2b";
export { ADAPTERS, getAdapter } from "./registry";
