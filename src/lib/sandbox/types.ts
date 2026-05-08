/**
 * Phase 18 — internal interface types used across the sandbox modules.
 *
 * Public contracts (the discriminated `SandboxConfig` union, the
 * `SandboxRunResult` shape, etc.) live in `src/lib/types/sandbox.ts`
 * because the browser session-player imports them. Keep this file
 * server-only.
 */

import type { SandboxLanguage, TestCase, TestResult } from "@/lib/types/sandbox";

/**
 * Per-language adapter contract. Each adapter knows how to take
 * student source + test cases and produce `TestResult[]` by writing
 * the right harness file + invoking the right interpreter inside an
 * E2B sandbox.
 *
 * Adapters do NOT manage the sandbox lifecycle themselves — they
 * receive a `SandboxHandle` so we can pool warm sandboxes per language.
 */
export interface LanguageAdapter {
  language: SandboxLanguage;
  /// Filename inside the sandbox where the student's source is written.
  studentFilename: string;
  /// Filename inside the sandbox where the harness is written.
  harnessFilename: string;
  /// Generated harness source (string-embedded). Runs every TestCase
  /// against the student source and emits a single JSON line on stdout
  /// shaped like `{"results": TestResult[]}`.
  harnessSource: string;
  /// Command to execute in the sandbox to run the harness.
  runCommand: (harnessPath: string) => string;
  /// Optional bootstrap command run once per sandbox lifetime
  /// (e.g. `pip install -q sympy`). Empty string skips.
  bootstrapCommand: string;
}

/// Minimal handle the adapters work against. Decouples them from the
/// concrete E2B SDK so we can swap providers later without rewriting
/// every adapter.
export interface SandboxHandle {
  /// Write a string file to the sandbox at `path`. Creates parent dirs.
  writeFile: (path: string, contents: string) => Promise<void>;
  /// Run a shell command. `timeoutMs` enforces a hard kill.
  runCommand: (command: string, timeoutMs: number) => Promise<{
    stdout: string;
    stderr: string;
    exitCode: number;
    runtimeMs: number;
  }>;
  /// Released back to the pool (or torn down when idle).
  release: () => Promise<void>;
}

/// Internal type the harness emits on stdout. Adapters parse a single
/// trailing JSON line off the captured stdout to build the
/// `TestResult[]` returned by `runStudentCode`.
export interface HarnessOutput {
  results: TestResult[];
  /// Anything the student's code printed to stdout BEFORE the harness
  /// took over output. Surfaced for debugging in the test panel.
  studentStdout?: string;
  /// Top-level error from the harness itself (not a per-test failure).
  /// Set when the student's source threw on import / syntax error.
  fatalError?: string;
}

/// Re-export so callers don't need two imports.
export type { TestCase, TestResult, SandboxLanguage };
