/**
 * Phase 18 — Python language adapter.
 *
 * Writes the student source as `/tmp/student.py` and a harness as
 * `/tmp/runner.py`. The harness imports `student`, iterates over the
 * test spec passed on stdin (a JSON blob), runs each test case
 * through either an entrypoint function call or a stdin-driven
 * subprocess, and emits a single JSON line on stdout shaped like
 * `{"results": TestResult[], "studentStdout": "..."}`.
 *
 * No external dependencies — only the Python stdlib.
 */

import type { LanguageAdapter } from "./types";

const HARNESS_SOURCE = `# Phase 18 Python test harness — emits one JSON line on stdout.
import sys, json, importlib, traceback, io, time, subprocess

TEST_SPEC = json.loads(sys.stdin.read() or "{}")
test_cases = TEST_SPEC.get("testCases", [])

results = []
fatal = None

# Try import first — a syntax error here means we fail every test.
student = None
try:
    spec = importlib.util.spec_from_file_location("student", "/tmp/student.py")
    student = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(student)
except Exception as e:
    fatal = "".join(traceback.format_exception_only(type(e), e)).strip()

for tc in test_cases:
    name = tc.get("name", "unnamed")
    entrypoint = tc.get("entrypoint")
    args = tc.get("args") or []
    expected_stdout = tc.get("expectedStdout")
    expected_return = tc.get("expectedReturn", None)
    has_expected_return = "expectedReturn" in tc and tc["expectedReturn"] is not None
    timeout_ms = tc.get("timeoutMs") or TEST_SPEC.get("perCaseTimeoutMs") or 5000
    timeout_s = max(0.1, timeout_ms / 1000.0)

    if fatal:
        results.append({
            "name": name,
            "passed": False,
            "expected": json.dumps(expected_return) if has_expected_return else expected_stdout,
            "actual": None,
            "runtimeMs": 0,
            "errorMessage": fatal,
        })
        continue

    started = time.time()
    actual = None
    error_message = None
    try:
        if entrypoint:
            fn = getattr(student, entrypoint, None)
            if fn is None:
                raise AttributeError("entrypoint '" + entrypoint + "' not defined")
            actual = fn(*args)
        else:
            # stdin-driven: re-run /tmp/student.py via subprocess for proper isolation.
            stdin_text = tc.get("stdin") or ""
            proc = subprocess.run(
                [sys.executable, "/tmp/student.py"],
                input=stdin_text,
                capture_output=True,
                text=True,
                timeout=timeout_s,
            )
            actual = proc.stdout
    except subprocess.TimeoutExpired:
        error_message = "test timed out after " + str(timeout_ms) + "ms"
    except Exception as e:
        error_message = "".join(traceback.format_exception_only(type(e), e)).strip()

    runtime_ms = int((time.time() - started) * 1000)
    if error_message is not None:
        passed = False
        actual_serialized = None
    elif has_expected_return:
        passed = actual == expected_return
        try:
            actual_serialized = json.dumps(actual)
        except (TypeError, ValueError):
            actual_serialized = str(actual)
    else:
        # stdin-script: trim trailing whitespace before compare.
        normalized_actual = (actual or "").rstrip()
        normalized_expected = (expected_stdout or "").rstrip()
        passed = normalized_actual == normalized_expected
        actual_serialized = normalized_actual

    expected_serialized = (
        json.dumps(expected_return) if has_expected_return else expected_stdout
    )

    results.append({
        "name": name,
        "passed": passed,
        "expected": expected_serialized,
        "actual": actual_serialized,
        "runtimeMs": runtime_ms,
        "errorMessage": error_message,
    })

print(json.dumps({"results": results}))
`;

export const pythonAdapter: LanguageAdapter = {
  language: "python",
  studentFilename: "/tmp/student.py",
  harnessFilename: "/tmp/runner.py",
  harnessSource: HARNESS_SOURCE,
  runCommand: (harnessPath) => `python3 ${harnessPath} < /tmp/test-spec.json`,
  bootstrapCommand: "",
};
