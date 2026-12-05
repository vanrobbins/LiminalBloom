import path from "node:path";

import { loadEnvConfig } from "@next/env";
import type { NextConfig } from "next";

// Next reads .env* only from this app's own folder; the keys live in the repo root, shared with Liminal Bloom.
loadEnvConfig(path.resolve(import.meta.dirname, "../.."));

const nextConfig: NextConfig = {
  // The workspace packages ship TypeScript source (no build step), so Next compiles them.
  transpilePackages: ["@liminal-bloom/auth", "@liminal-bloom/db", "@liminal-bloom/scheduler", "@liminal-bloom/services", "@liminal-bloom/ui"],
};

export default nextConfig;
