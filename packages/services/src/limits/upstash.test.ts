import { beforeEach, describe, expect, it, vi } from "vitest";

const { slidingWindow, ctor } = vi.hoisted(() => ({
  slidingWindow: vi.fn((max: number, window: string) => ({ max, window })),
  ctor: vi.fn(),
}));
vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow = slidingWindow;
    constructor(options: unknown) {
      ctor(options);
    }
    async limit() {
      return { success: true, reset: 0 };
    }
  },
}));
vi.mock("@upstash/redis", () => ({ Redis: class {} }));

import { makeUpstashLimiter } from "./upstash";

const RULE = { name: "x", max: 3, windowSec: 600 };
const CONFIG = { url: "https://u", token: "t" };

describe("upstash limiter adapter", () => {
  it("maps success and refusal, converting reset to a wait", async () => {
    const results = [
      { success: true, reset: 0 },
      { success: false, reset: 5_500 },
    ];
    const limiter = makeUpstashLimiter(CONFIG, { now: () => 1_000, ratelimitFor: () => ({ limit: async () => results.shift()!, getRemaining: async () => ({ remaining: 1, reset: 0 }) }) });
    expect(await limiter.limit("k", RULE)).toEqual({ ok: true, retryAfterMs: 0 });
    expect(await limiter.limit("k", RULE)).toEqual({ ok: false, retryAfterMs: 4_500 });
  });

  it("fails open and logs when Upstash throws", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const limiter = makeUpstashLimiter(CONFIG, {
      ratelimitFor: () => ({
        limit: async () => {
          throw new Error("down");
        },
        getRemaining: async () => {
          throw new Error("down");
        },
      }),
    });
    expect(await limiter.limit("k", RULE)).toEqual({ ok: true, retryAfterMs: 0 });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("fails closed for a failClosed (auth) rule when Upstash throws", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const limiter = makeUpstashLimiter(CONFIG, {
      ratelimitFor: () => ({
        limit: async () => {
          throw new Error("down");
        },
        getRemaining: async () => {
          throw new Error("down");
        },
      }),
    });
    expect(await limiter.limit("k", { ...RULE, failClosed: true })).toMatchObject({ ok: false });
    expect(await limiter.limit("k", RULE)).toEqual({ ok: true, retryAfterMs: 0 });
    log.mockRestore();
  });

  it("peek reads the remaining count without a hit, and fails open or closed like limit", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const limit = vi.fn(async () => ({ success: true, reset: 0 }));
    const limiter = makeUpstashLimiter(CONFIG, {
      now: () => 1_000,
      ratelimitFor: () => ({ limit, getRemaining: async () => ({ remaining: 0, reset: 5_500 }) }),
    });
    expect(await limiter.peek("k", RULE)).toEqual({ ok: false, retryAfterMs: 4_500 });
    expect(limit).not.toHaveBeenCalled();
    const open = makeUpstashLimiter(CONFIG, { ratelimitFor: () => ({ limit, getRemaining: async () => ({ remaining: 3, reset: 0 }) }) });
    expect(await open.peek("k", RULE)).toEqual({ ok: true, retryAfterMs: 0 });
    const down = makeUpstashLimiter(CONFIG, {
      ratelimitFor: () => ({
        limit,
        getRemaining: async () => {
          throw new Error("down");
        },
      }),
    });
    expect(await down.peek("k", { ...RULE, failClosed: true })).toMatchObject({ ok: false });
    expect(await down.peek("k", RULE)).toEqual({ ok: true, retryAfterMs: 0 });
    log.mockRestore();
  });

  it("builds one Ratelimit per distinct rule", async () => {
    const build = vi.fn(() => ({ limit: async () => ({ success: true, reset: 0 }), getRemaining: async () => ({ remaining: 1, reset: 0 }) }));
    const limiter = makeUpstashLimiter(CONFIG, { ratelimitFor: build });
    await limiter.limit("a", RULE);
    await limiter.limit("b", RULE);
    await limiter.limit("a", { ...RULE, max: 4 });
    expect(build).toHaveBeenCalledTimes(2);
  });

  describe("with the real Ratelimit class (mocked module)", () => {
    beforeEach(() => {
      ctor.mockClear();
      slidingWindow.mockClear();
    });

    it("uses a sliding window in seconds and a lb: prefix, and builds nothing at import", async () => {
      expect(ctor).not.toHaveBeenCalled();
      await makeUpstashLimiter(CONFIG).limit("k", RULE);
      expect(slidingWindow).toHaveBeenCalledWith(3, "600 s");
      expect(ctor).toHaveBeenCalledWith(expect.objectContaining({ prefix: "lb:x", analytics: false }));
    });
  });
});
