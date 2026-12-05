// Better Auth's `rateLimit.customStorage` over any Limiter, so its HTTP limits are shared through Upstash
// when that is on. One counter name ("ba"), and one Ratelimit per distinct window and max (cached below it).

import type { BetterAuthStorage, Limiter } from "./types";

/** Better Auth keys are `<ip><path>`. These paths guard guesses and mail, so an Upstash error refuses them (the rest fail open). */
const FAIL_CLOSED = ["/sign-in", "/sign-up", "/two-factor", "/request-password-reset", "/reset-password", "/send-verification-email"];
export const isFailClosedKey = (key: string): boolean => FAIL_CLOSED.some((path) => key.includes(path));

export function betterAuthStorage(limiter: Limiter): BetterAuthStorage {
  return {
    async consume(key, { window, max }) {
      const result = await limiter.limit(key, { name: "ba", max, windowSec: window, failClosed: isFailClosedKey(key) });
      return result.ok ? { allowed: true, retryAfter: null } : { allowed: false, retryAfter: Math.ceil(result.retryAfterMs / 1000) };
    },
  };
}
