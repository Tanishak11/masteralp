import { z } from "zod/v4";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DIRECT_URL: z.string().optional(),
  NEXTAUTH_SECRET: z.string().min(16, "NEXTAUTH_SECRET must be at least 16 characters"),
  NEXTAUTH_URL: z.url("NEXTAUTH_URL must be a valid URL").optional(),
  AUTH_TRUST_HOST: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  CRON_SECRET: z.string().optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  STORAGE_PROVIDER: z.enum(["local", "gcs", "supabase"]).default("local"),
  GCS_BUCKET: z.string().optional(),
  GCS_PROJECT_ID: z.string().optional(),
  SUPABASE_URL: z.url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  SUPABASE_STORAGE_BUCKET: z.string().min(1).optional(),
  REDIS_URL: z.string().optional(),
  EMAIL_PROVIDER: z.enum(["console", "sendgrid", "resend"]).default("console"),
  SENDGRID_API_KEY: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("MasterAlp <noreply@masteralp.com>"),

  /// Syllabus foundation feature flag. When "off" (default), the Syllabus
  /// tab is hidden, the onboarding step is hidden, and the mastery-coupling
  /// helper short-circuits so daily-composer keeps its pre-syllabus
  /// behaviour verbatim. Flip to "on" per environment after smoke-testing.
  SYLLABUS_FEATURE: z.enum(["on", "off"]).default("off"),

  /// How aggressively the current-week signal biases mission selection.
  /// "soft" (default) — ×1.3 candidate-level priority multiplier.
  /// "hard"           — pre-filter each bucket's candidate pool to current-week
  ///                    concepts + direct prerequisites (pilot only).
  /// "off"            — disable even when a published syllabus exists.
  SYLLABUS_COUPLING_MODE: z.enum(["soft", "hard", "off"]).default("soft"),

  /// Syllabus-first UI mode. "v1" (default) keeps the current student class
  /// dashboard + mastery path + professor course overview exactly as-is.
  /// "v2" enables the week-first redesign: `WeekFirstClassHome` on
  /// /student/courses/[id], weekly-bucketed Mastery Path, and syllabus-as-home
  /// on /professor/courses/[id]. Gated separately from SYLLABUS_FEATURE so
  /// we can flip UI independently of backend coupling semantics.
  SYLLABUS_UI_MODE: z.enum(["v1", "v2"]).default("v1"),

  /// Background AI lesson-suggestion on material upload. "off" (default)
  /// keeps uploads fully manual. "on" fires `material-lesson-suggester`
  /// after chunking; results appear in the upload UI's LessonLinkPrompt.
  /// Separate flag so we can disable if the LLM is flaky without touching
  /// the rest of the syllabus UI.
  SYLLABUS_AI_SUGGEST: z.enum(["on", "off"]).default("off"),

  /// Mastery Path v2 master gate. When "false" (default), the v2 nav entry
  /// is hidden everywhere and /student/mastery-path-v2 redirects to v1.
  /// Per-user opt-in is also required (users.masteryPathV2). Both must be
  /// true for a student to land on v2 — keeps the CS 47 pilot on v1 while
  /// we beta-test v2 with a small set of opted-in students.
  /// NEXT_PUBLIC_ prefix exposes it to client components for the nav link.
  NEXT_PUBLIC_MASTERY_PATH_V2: z.enum(["true", "false"]).default("false"),
}).superRefine((env, ctx) => {
  // In production, the chosen storage backend must have its required vars set.
  // Prevents the silent "STORAGE_PROVIDER=supabase with no SUPABASE_URL falls
  // back to local" failure mode that sent files to ephemeral container disk
  // in the first Cloud Run revision.
  if (env.NODE_ENV !== "production") return;

  if (env.STORAGE_PROVIDER === "supabase") {
    if (!env.SUPABASE_URL) {
      ctx.addIssue({ code: "custom", path: ["SUPABASE_URL"], message: "SUPABASE_URL is required when STORAGE_PROVIDER=supabase in production" });
    }
    if (!env.SUPABASE_SERVICE_ROLE_KEY) {
      ctx.addIssue({ code: "custom", path: ["SUPABASE_SERVICE_ROLE_KEY"], message: "SUPABASE_SERVICE_ROLE_KEY is required when STORAGE_PROVIDER=supabase in production" });
    }
    if (!env.SUPABASE_STORAGE_BUCKET) {
      ctx.addIssue({ code: "custom", path: ["SUPABASE_STORAGE_BUCKET"], message: "SUPABASE_STORAGE_BUCKET is required when STORAGE_PROVIDER=supabase in production" });
    }
  }

  if (env.STORAGE_PROVIDER === "gcs" && !env.GCS_BUCKET) {
    ctx.addIssue({ code: "custom", path: ["GCS_BUCKET"], message: "GCS_BUCKET is required when STORAGE_PROVIDER=gcs in production" });
  }
});

function validateEnv() {
  // Skip full validation during `next build`. Cloud Build runs `next build`
  // inside the Docker image WITHOUT access to Secret Manager — DATABASE_URL,
  // NEXTAUTH_SECRET, etc. are only injected at container startup. Next.js
  // sets NEXT_PHASE=phase-production-build during the build step, which is
  // how we distinguish "type-check + route-collect" from real runtime.
  // Runtime validation below still fires hard in production; this only
  // short-circuits the build-time module-load pass.
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return process.env as unknown as z.infer<typeof envSchema>;
  }

  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    console.error("Invalid environment variables:\n" + formatted);

    if (process.env.NODE_ENV === "production") {
      throw new Error("Invalid environment variables");
    }
  }
  return result.success ? result.data : (process.env as unknown as z.infer<typeof envSchema>);
}

export const env = validateEnv();
export type Env = z.infer<typeof envSchema>;
