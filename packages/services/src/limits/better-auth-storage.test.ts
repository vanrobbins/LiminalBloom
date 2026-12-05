import { describe, expect, it, vi } from "vitest";

import { betterAuthStorage } from "./better-auth-storage";
import type { Limiter } from "./types";

describe("Better Auth storage", () => {
  it("allows with a null retryAfter", async () => {
    const limiter: Limiter = { limit: vi.fn(async () => ({ ok: true, retryAfterMs: 0 })), peek: async () => ({ ok: true, retryAfterMs: 0 }) };
    expect(await betterAuthStorage(limiter).consume("1.2.3.4|/x", { window: 10, max: 3 })).toEqual({ allowed: true, retryAfter: null });
    expect(limiter.limit).toHaveBeenCalledWith("1.2.3.4|/x", { name: "ba", max: 3, windowSec: 10, failClosed: false });
  });

  it("marks sign-in, sign-up, two-factor and reset paths fail-closed, and other paths not", async () => {
    const limiter: Limiter = { limit: vi.fn(async () => ({ ok: true, retryAfterMs: 0 })), peek: async () => ({ ok: true, retryAfterMs: 0 }) };
    const storage = betterAuthStorage(limiter);
    for (const path of ["/sign-in/email", "/sign-up/email", "/two-factor/verify-totp", "/request-password-reset", "/send-verification-email"]) {
      await storage.consume(`1.2.3.4${path}`, { window: 10, max: 3 });
      expect(limiter.limit).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ failClosed: true }));
    }
    await storage.consume("1.2.3.4/get-session", { window: 10, max: 3 });
    expect(limiter.limit).toHaveBeenLastCalledWith(expect.any(String), expect.objectContaining({ failClosed: false }));
  });

  it("refuses with retryAfter in whole seconds, rounded up", async () => {
    const limiter: Limiter = { limit: async () => ({ ok: false, retryAfterMs: 2_001 }), peek: async () => ({ ok: true, retryAfterMs: 0 }) };
    expect(await betterAuthStorage(limiter).consume("k", { window: 10, max: 3 })).toEqual({ allowed: false, retryAfter: 3 });
  });
});
