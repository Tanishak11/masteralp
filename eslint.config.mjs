import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Build artifacts from prior Vercel deploys are not source we maintain.
    // Once Vercel is fully retired (Phase 4) this directory will go away.
    ".vercel/**",
    // Generated Prisma client.
    "src/generated/**",
  ]),
]);

export default eslintConfig;
