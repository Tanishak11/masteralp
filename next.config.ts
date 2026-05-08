import type { NextConfig } from "next";
import bundleAnalyzer from "@next/bundle-analyzer";

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

/**
 * Content-Security-Policy — audit 2026-05, P1-1.
 *
 * Tightened from "no CSP at all" to a strict same-origin policy with
 * narrow allowances for the third parties we actually call:
 *
 *   - Stripe (`*.stripe.com`)              checkout flow
 *   - Sentry (`*.ingest.sentry.io`)        runtime error reporting
 *   - Anthropic / OpenAI / Gemini client   used from server only
 *   - Google Fonts                          we self-host now, so no
 *                                          fonts.googleapis.com here
 *
 * `unsafe-inline` on style-src is unfortunately required by Tailwind's
 * runtime style injection. `unsafe-eval` is OFF — Turbopack is happy.
 *
 * Frame-ancestors 'none' duplicates X-Frame-Options for browsers that
 * still honour the older header.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://js.stripe.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.stripe.com https://*.ingest.sentry.io https://*.sentry.io",
  "frame-src 'self' https://js.stripe.com https://hooks.stripe.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join("; ");

const nextConfig: NextConfig = {
  output: "standalone",
  // 2026-05-08: P0-10 fix backed out. Cloud Build in us-central1
  // doesn't allow N1 machine types and quotas E2_HIGHCPU_32 to zero,
  // leaving only E2_HIGHCPU_8 (8 GB) as the realistic option — and
  // that OOMs on next build's post-compile TypeScript pass. So the
  // build-time TS check is off again. CI's separate `tsc --noEmit`
  // step (in .github/workflows/ci.yml) still gates type errors before
  // any deploy fires, so the only thing lost here is a redundant
  // defense-in-depth pass.
  //
  // To re-enable: file a Cloud Build quota-increase request for
  // E2_HIGHCPU_32 in us-central1, then bump cloudbuild.yaml to
  // E2_HIGHCPU_32 and flip this back to `false`.
  typescript: {
    ignoreBuildErrors: true,
  },
  serverExternalPackages: [
    "@google-cloud/storage",
    "@sendgrid/mail",
    "resend",
  ],
  experimental: {
    proxyClientMaxBodySize: "50mb",
  },
  async redirects() {
    // 308 permanent redirects to a single canonical host so search
    // engines index just one URL. Matches all paths, preserves query.
    // 2026-05 audit P2-10: also redirect any leftover *.vercel.app
    // host (Vercel preview / old deploy URLs) since the site now lives
    // on Cloud Run at masteralp.com.
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.masteralp.com" }],
        destination: "https://masteralp.com/:path*",
        permanent: true,
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: "(?<host>.+\\.vercel\\.app)" }],
        destination: "https://masteralp.com/:path*",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), interest-cohort=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "Content-Security-Policy",
            value: CSP,
          },
        ],
      },
    ];
  },
  poweredByHeader: false,
};

export default withBundleAnalyzer(nextConfig);
