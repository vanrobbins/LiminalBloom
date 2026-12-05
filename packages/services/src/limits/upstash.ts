// Limiter over Upstash Redis (REST), one `Ratelimit.slidingWindow` per distinct rule, built on first use.
//
// Nothing here runs at import: `Redis` and `Ratelimit` are built lazily so a build with no keys never touches
// them. A broken or slow Upstash lets the hit through and logs, except for `failClosed` (auth) rules, which refuse.

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

import type { LimitResult, Limiter, Rule } from "./types";

/** The slice of `Ratelimit` this adapter uses; tests pass a fake. */
export type RatelimitLike = {
  limit(id: string): Promise<{ success: boolean; reset: number }>;
  getRemaining(id: string): Promise<{ remaining: number; reset: number }>;
};

export type UpstashDeps = {
  now?: () => number;
  ratelimitFor?: (rule: Rule) => RatelimitLike;
};

export function makeUpstashLimiter(config: { url: string; token: string }, deps: UpstashDeps = {}): Limiter {
  const now = deps.now ?? Date.now;
  const cache = new Map<string, RatelimitLike>();
  let redis: Redis | undefined;

  const build =
    deps.ratelimitFor ??
    ((rule: Rule): RatelimitLike => {
      redis ??= new Redis({ url: config.url, token: config.token });
      return new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(rule.max, `${rule.windowSec} s`),
        prefix: `lb:${rule.name}`,
        analytics: false,
      });
    });

  function ratelimitFor(rule: Rule): RatelimitLike {
    const id = `${rule.name}|${rule.max}|${rule.windowSec}`;
    let found = cache.get(id);
    if (!found) {
      found = build(rule);
      cache.set(id, found);
    }
    return found;
  }

  /** Shared failure handling: a failClosed rule refuses, the rest let the hit through. */
  function failed(rule: Rule, error: unknown): LimitResult {
    const reason = error instanceof Error ? error.message : error;
    if (rule.failClosed) {
      console.error("Limiter: Upstash failed, refusing the request (auth rule).", reason);
      return { ok: false, retryAfterMs: 60_000 };
    }
    console.error("Limiter: Upstash failed, letting the request through.", reason);
    return { ok: true, retryAfterMs: 0 };
  }

  return {
    async peek(key: string, rule: Rule): Promise<LimitResult> {
      try {
        const result = await ratelimitFor(rule).getRemaining(key);
        return result.remaining > 0 ? { ok: true, retryAfterMs: 0 } : { ok: false, retryAfterMs: Math.max(0, result.reset - now()) };
      } catch (error) {
        return failed(rule, error);
      }
    },

    async limit(key: string, rule: Rule): Promise<LimitResult> {
      try {
        const result = await ratelimitFor(rule).limit(key);
        return result.success ? { ok: true, retryAfterMs: 0 } : { ok: false, retryAfterMs: Math.max(0, result.reset - now()) };
      } catch (error) {
        return failed(rule, error);
      }
    },
  };
}
