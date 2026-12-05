import { describe, expect, it } from "vitest";

import { makeMemoryLimiter } from "./memory";

const PER_MINUTE = { name: "a", max: 2, windowSec: 60 };

describe("memory limiter", () => {
  it("allows max hits then refuses with the wait until the oldest slides out", async () => {
    let t = 1_000_000;
    const limiter = makeMemoryLimiter({ now: () => t });

    expect((await limiter.limit("k", PER_MINUTE)).ok).toBe(true);
    t += 10_000;
    expect((await limiter.limit("k", PER_MINUTE)).ok).toBe(true);
    t += 10_000;
    expect(await limiter.limit("k", PER_MINUTE)).toEqual({ ok: false, retryAfterMs: 40_000 });
  });

  it("lets a hit through once the window has slid", async () => {
    let t = 0;
    const limiter = makeMemoryLimiter({ now: () => t });
    await limiter.limit("k", PER_MINUTE);
    await limiter.limit("k", PER_MINUTE);
    expect((await limiter.limit("k", PER_MINUTE)).ok).toBe(false);
    t += 60_001;
    expect((await limiter.limit("k", PER_MINUTE)).ok).toBe(true);
  });

  it("does not count refused hits against the window", async () => {
    let t = 0;
    const limiter = makeMemoryLimiter({ now: () => t });
    await limiter.limit("k", PER_MINUTE);
    await limiter.limit("k", PER_MINUTE);
    t += 30_000;
    await limiter.limit("k", PER_MINUTE);
    t += 30_001;
    expect((await limiter.limit("k", PER_MINUTE)).ok).toBe(true);
  });

  it("keeps two rules and two keys apart", async () => {
    const limiter = makeMemoryLimiter({ now: () => 0 });
    const day = { name: "b", max: 1, windowSec: 86_400 };
    expect((await limiter.limit("k", day)).ok).toBe(true);
    expect((await limiter.limit("k", day)).ok).toBe(false);
    expect((await limiter.limit("k", PER_MINUTE)).ok).toBe(true);
    expect((await limiter.limit("other", day)).ok).toBe(true);
  });

  it("peek reports a used-up rule without counting a hit", async () => {
    const limiter = makeMemoryLimiter({ now: () => 0 });
    expect((await limiter.peek("k", PER_MINUTE)).ok).toBe(true);
    expect((await limiter.peek("k", PER_MINUTE)).ok).toBe(true);
    expect((await limiter.peek("k", PER_MINUTE)).ok).toBe(true);
    await limiter.limit("k", PER_MINUTE);
    await limiter.limit("k", PER_MINUTE);
    expect(await limiter.peek("k", PER_MINUTE)).toEqual({ ok: false, retryAfterMs: 60_000 });
    expect((await limiter.limit("k", PER_MINUTE)).ok).toBe(false);
  });
});
