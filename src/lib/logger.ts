type LogLevel = "debug" | "info" | "warn" | "error";

interface LogEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
  [key: string]: unknown;
}

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const MIN_LEVEL = (process.env.LOG_LEVEL as LogLevel) || "info";

function shouldLog(level: LogLevel): boolean {
  return LOG_LEVELS[level] >= LOG_LEVELS[MIN_LEVEL];
}

/**
 * In production, output Cloud Logging–compatible JSON (severity field).
 * In dev, output human-readable lines.
 */
function formatEntry(entry: LogEntry): string {
  if (process.env.NODE_ENV === "production") {
    const { level, ...rest } = entry;
    return JSON.stringify({
      severity: level.toUpperCase(),
      ...rest,
    });
  }
  const { level, message, timestamp, ...rest } = entry;
  const extras = Object.keys(rest).length > 0 ? ` ${JSON.stringify(rest)}` : "";
  return `[${timestamp}] ${level.toUpperCase()} ${message}${extras}`;
}

/**
 * Substring matches against keys; if any of these appear we redact the
 * value (audit 2026-05, P1-6). This catches `password`, `passwordHash`,
 * `email`, `userEmail`, `studentEmail`, `authorization`, `set-cookie`,
 * `cronSecret`, etc. without listing every variant.
 */
const REDACT_KEY_FRAGMENTS = [
  "password",
  "secret",
  "token",
  "authorization",
  "cookie",
  "session",
  "api_key",
  "apikey",
  "private_key",
  "privatekey",
  "creditcard",
  "ssn",
];

const REDACT_PII_FRAGMENTS = ["email", "phone"];

function redactValue(value: unknown): unknown {
  if (typeof value === "string" && value.length > 0) return "[REDACTED]";
  return value;
}

function maskEmail(value: unknown): unknown {
  if (typeof value !== "string" || !value.includes("@")) return "[REDACTED]";
  const [local, domain] = value.split("@", 2);
  const head = local.slice(0, 1);
  return `${head}${"*".repeat(Math.max(2, local.length - 1))}@${domain}`;
}

function redact(input: unknown, depth = 0): unknown {
  if (depth > 4) return input; // depth guard against pathological objects
  if (input === null || input === undefined) return input;
  if (Array.isArray(input)) return input.map((v) => redact(v, depth + 1));
  if (typeof input !== "object") return input;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const lower = k.toLowerCase();
    if (REDACT_KEY_FRAGMENTS.some((f) => lower.includes(f))) {
      out[k] = redactValue(v);
      continue;
    }
    if (REDACT_PII_FRAGMENTS.some((f) => lower.includes(f))) {
      out[k] = maskEmail(v);
      continue;
    }
    out[k] = redact(v, depth + 1);
  }
  return out;
}

function log(level: LogLevel, message: string, meta?: Record<string, unknown>) {
  if (!shouldLog(level)) return;

  const safeMeta = meta
    ? (redact(meta) as Record<string, unknown>)
    : undefined;
  const entry: LogEntry = {
    level,
    message,
    timestamp: new Date().toISOString(),
    ...safeMeta,
  };

  const formatted = formatEntry(entry);

  switch (level) {
    case "error":
      console.error(formatted);
      break;
    case "warn":
      console.warn(formatted);
      break;
    default:
      console.log(formatted);
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => log("debug", message, meta),
  info: (message: string, meta?: Record<string, unknown>) => log("info", message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => log("warn", message, meta),
  error: (message: string, meta?: Record<string, unknown>) => log("error", message, meta),
};

let _counter = 0;

/** Generate a short request ID for tracing (no crypto dependency). */
export function generateRequestId(): string {
  const ts = Date.now().toString(36);
  const seq = (++_counter % 0xffff).toString(36).padStart(3, "0");
  return `${ts}-${seq}`;
}
