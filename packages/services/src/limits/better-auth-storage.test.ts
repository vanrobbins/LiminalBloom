import { describe, expect, it, vi } from "vitest";

import { betterAuthStorage } from "./better-auth-storage";
import type { Limiter } from "./types";

describe("Better Auth storage", () => {
  it("allows with a null retryAfter", async () => {
    const limiter: Limiter = { limit: vi.fn(async () => ({ ok: true, retryAfterMs: 0 })) };
    expect(await betterAuthStorage(limiter).consume("1.2.3.4|/x", { window: 10, max: 3 })).toEqual({ allowed: true, retryAfter: null });
    expect(limiter.limit).toHaveBeenCalledWith("1.2.3.4|/x", { name: "ba", max: 3, windowSec: 10 });
  });

  it("refuses with retryAfter in whole seconds, rounded up", async () => {
    const limiter: Limiter = { limit: async () => ({ ok: false, retryAfterMs: 2_001 }) };
    expect(await betterAuthStorage(limiter).consume("k", { window: 10, max: 3 })).toEqual({ allowed: false, retryAfter: 3 });
  });
});
