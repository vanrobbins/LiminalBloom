import type { NextConfig } from "next";

// Every response (0.8.4c S1). The CSP is in proxy.ts: it needs a fresh nonce per request.
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=(), publickey-credentials-get=(self), publickey-credentials-create=(self)" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The workspace packages ship TypeScript source (no build step), so Next compiles them (0.8.0 spec §4).
  transpilePackages: ["@liminal-bloom/auth", "@liminal-bloom/db", "@liminal-bloom/scheduler", "@liminal-bloom/services", "@liminal-bloom/ui"],
  // The dev badge is bottom-right because bottom-left covers the tablet rail's
  // account button; it is hidden under Playwright (E2E) because bottom-right
  // covers the phone tabs' Account link.
  devIndicators: process.env.E2E ? false : { position: "bottom-right" },
  // Product images are shrunk in the browser to at most 2 MB (spec §5.4); the
  // default 1 MB action limit would refuse them. A little headroom for the form.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  // Search merged into Products (Week 6.5 spec §2.1); old links keep their query.
  // Temporary (307): a 308 is cached forever. (The command palette, 0.7.0.8, didn't claim the word: it has no URL.)
  // People and Roles moved into the Store panel (0.7.0.7 spec section 2.1): `/store` and `/store/roles`.
  // Config redirects run before any page, so the guards there decide who sees what; 307 for the same reason.
  // The public share page (0.7.6 spec 4.3) is never stored by a shared cache or the browser; its images set their own
  // `private, max-age=300`, so only the one-segment page path matches here, not /s/:token/images/...
  headers: async () => [
    { source: "/(.*)", headers: SECURITY_HEADERS },
    { source: "/s/:token", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
  ],
  redirects: async () => [
    { source: "/search", destination: "/products", permanent: false },
    { source: "/people", destination: "/store", permanent: false },
    { source: "/roles", destination: "/store/roles", permanent: false },
  ],
};

export default nextConfig;
