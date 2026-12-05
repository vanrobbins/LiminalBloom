// What every limiter speaks (0.8.4 spec section 3.1 and 6).

/** One limit: `max` hits per `windowSec`. `name` separates counters (and prefixes the Redis keys). */
export type Rule = { name: string; max: number; windowSec: number };

export type LimitResult = { ok: boolean; retryAfterMs: number };

export type Limiter = {
  /** Count one hit for `key` under `rule`. Never throws: a broken backend lets the hit through. */
  limit(key: string, rule: Rule): Promise<LimitResult>;
};

/** Better Auth 1.7.27 `rateLimit.customStorage`: `window` and `retryAfter` are seconds. */
export type BetterAuthStorage = {
  consume(key: string, rule: { window: number; max: number }): Promise<{ allowed: boolean; retryAfter: number | null }>;
};
