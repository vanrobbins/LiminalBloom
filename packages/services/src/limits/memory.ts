// Sliding-window limiter held in memory: per server instance, so it only bounds one instance.
// Used when Upstash is off, and by every test (a fake clock moves the window).

import type { LimitResult, Limiter, Rule } from "./types";

export function makeMemoryLimiter(deps: { now?: () => number } = {}): Limiter {
  const now = deps.now ?? Date.now;
  const hits = new Map<string, number[]>();

  return {
    async peek(key: string, rule: Rule): Promise<LimitResult> {
      const at = now();
      const windowMs = rule.windowSec * 1000;
      const live = (hits.get(`${rule.name}:${key}`) ?? []).filter((t) => t > at - windowMs);
      return live.length >= rule.max ? { ok: false, retryAfterMs: Math.max(0, live[0] + windowMs - at) } : { ok: true, retryAfterMs: 0 };
    },

    async limit(key: string, rule: Rule): Promise<LimitResult> {
      const id = `${rule.name}:${key}`;
      const at = now();
      const windowMs = rule.windowSec * 1000;
      const live = (hits.get(id) ?? []).filter((t) => t > at - windowMs);

      if (live.length >= rule.max) {
        hits.set(id, live);
        return { ok: false, retryAfterMs: Math.max(0, live[0] + windowMs - at) };
      }

      live.push(at);
      hits.set(id, live);
      return { ok: true, retryAfterMs: 0 };
    },
  };
}
