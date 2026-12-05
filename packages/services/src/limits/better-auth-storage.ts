// Better Auth's `rateLimit.customStorage` over any Limiter, so its HTTP limits are shared through Upstash
// when that is on. One counter name ("ba"), and one Ratelimit per distinct window and max (cached below it).

import type { BetterAuthStorage, Limiter } from "./types";

export function betterAuthStorage(limiter: Limiter): BetterAuthStorage {
  return {
    async consume(key, { window, max }) {
      const result = await limiter.limit(key, { name: "ba", max, windowSec: window });
      return result.ok ? { allowed: true, retryAfter: null } : { allowed: false, retryAfter: Math.ceil(result.retryAfterMs / 1000) };
    },
  };
}
