import type { NextConfig } from "next";
import bundleAnalyzer from "@next/bundle-analyzer";

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

const nextConfig: NextConfig = {
  output: "standalone",
  // Skip the post-compile TypeScript pass during `next build`. Cloud Build's
  // E2_HIGHCPU_8 worker (8 GB RAM) OOMs on it after the codebase + NFT trace
  // bloat from bug-fix-drafter.ts. Type-checking still runs in CI and locally.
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
    // 308 permanent redirect www.masteralp.com → masteralp.com so search engines
    // index only one canonical host. Matches all paths, preserves query string.
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.masteralp.com" }],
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
        ],
      },
    ];
  },
  poweredByHeader: false,
};

export default withBundleAnalyzer(nextConfig);
