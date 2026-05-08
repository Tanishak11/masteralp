import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// 2026-05 audit P0-9: real rule overrides so we can flip
// `--max-warnings=0` in package.json without lighting up 80+ cosmetic
// errors. Each downgrade has a reason — kept here so reviewers can
// flip a rule back later without trawling git history.
const ruleOverrides = {
  // Cosmetic: ' and " in JSX get auto-escaped by React already. The
  // rule was never about runtime safety, just legibility, and the
  // current codebase has 77 historical instances.
  "react/no-unescaped-entities": "off",
  // Convention: leading underscore signals "intentionally unused"
  // (parser-renamed args, destructuring rest pulls, etc.).
  "@typescript-eslint/no-unused-vars": [
    "warn",
    {
      argsIgnorePattern: "^_",
      varsIgnorePattern: "^_",
      caughtErrorsIgnorePattern: "^_",
      destructuredArrayIgnorePattern: "^_",
    },
  ],
  // React 19 hooks-plugin rules that ship in core-web-vitals are still
  // immature: `purity` flags every `await Promise.all([db.x.count(),
  // …])` inside an async Server Component as if it were a hook
  // violation, which is a category error (Server Components are not
  // hooks). We downgrade the ones that misfire on this codebase and
  // keep the rest as warnings so real anti-patterns are still visible
  // in editor highlighting.
  "react-hooks/purity": "off",
  "react-hooks/set-state-in-effect": "warn",
  "react-hooks/immutability": "warn",
  "react-hooks/static-components": "warn",
  "react-hooks/refs": "warn",
  "react-hooks/exhaustive-deps": "warn",
};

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
  {
    rules: ruleOverrides,
  },
]);

export default eslintConfig;
