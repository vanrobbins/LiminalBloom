import path from "node:path";

import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";

// Next reads .env* only from this app's own folder; the keys live in the repo root, shared with Liminal Bloom.
loadEnvConfig(path.resolve(import.meta.dirname, "../.."));

// Every response (0.8.4c S1). The CSP is in proxy.ts: it needs a fresh nonce per request.
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=(), publickey-credentials-get=(), publickey-credentials-create=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The import sends up to 2 MB of files in one action; JSON-encoding the text can grow it, so the limit is 4 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  headers: async () => [{ source: "/(.*)", headers: SECURITY_HEADERS }],
  // The workspace packages ship TypeScript source (no build step), so Next compiles them.
  transpilePackages: ["@liminal-bloom/auth", "@liminal-bloom/db", "@liminal-bloom/scheduler", "@liminal-bloom/services", "@liminal-bloom/ui"],
};

export default nextConfig;
