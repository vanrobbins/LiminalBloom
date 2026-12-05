import { afterEach, describe, expect, it, vi } from "vitest";

async function load(env: Record<string, string>) {
  vi.resetModules();
  vi.unstubAllEnvs();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return import("./email-confirm");
}

afterEach(() => vi.unstubAllEnvs());

describe("confirmationRequired", () => {
  it("is on only when Resend is configured", async () => {
    const on = await load({ RESEND_API_KEY: "re_x", MAIL_FROM: "Liminal Bloom <a@b.co>" });
    expect(on.confirmationRequired()).toBe(true);
    expect(on.isUnconfirmed({ emailVerified: false })).toBe(true);
    expect(on.isUnconfirmed({ emailVerified: true })).toBe(false);
  });

  it("is off with no keys, and in the e2e outbox", async () => {
    expect((await load({ RESEND_API_KEY: "", MAIL_FROM: "" })).confirmationRequired()).toBe(false);
    const outbox = await load({ RESEND_API_KEY: "", MAIL_FROM: "", E2E: "1", VERCEL: "" });
    expect(outbox.confirmationRequired()).toBe(false);
    expect(outbox.isUnconfirmed({ emailVerified: false })).toBe(false);
  });
});
