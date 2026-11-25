import type { NextConfig } from "next";

/**
 * REPLATE AI — Next.js configuration.
 *
 * Cache Components is intentionally disabled: almost every application route is
 * authenticated and organisation-scoped, so the classic dynamic rendering model
 * (dynamic by default when cookies/headers are read) is simpler and safer here.
 * Public marketing routes are still statically prerendered.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const supabaseHost = (() => {
  try {
    return process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).hostname : undefined;
  } catch {
    return undefined;
  }
})();

/**
 * Content Security Policy. The browser only talks to this origin (Supabase,
 * the ML service and the Claude API are called server-side), plus signed
 * Supabase Storage image URLs. 'unsafe-inline' scripts are needed for Next.js
 * hydration without per-request nonces; 'unsafe-eval' only in development.
 */
function contentSecurityPolicy(): string {
  const dev = process.env.NODE_ENV !== "production";
  const storage = supabaseHost ? ` https://${supabaseHost}` : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${storage}`,
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // Only when served over HTTPS, so a local `next start` on http://localhost still works.
    ...(process.env.APP_URL?.startsWith("https://") ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ["postgres", "embedded-postgres"],
  experimental: {
    serverActions: {
      // CSV datasets and listing images are uploaded through route handlers, but
      // forms with long free-text fields still need some headroom over the 1 MB default.
      bodySizeLimit: "2mb",
    },
  },
  images: {
    remotePatterns: supabaseHost
      ? [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/sign/**" }]
      : [],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    const headers = [...securityHeaders, { key: "Content-Security-Policy", value: contentSecurityPolicy() }];
    if (process.env.NODE_ENV === "production") {
      headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" });
    }
    return [{ source: "/:path*", headers }];
  },
};

export default nextConfig;
