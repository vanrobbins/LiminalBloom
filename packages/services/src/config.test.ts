// The gates in 0.8.4 spec section 3.1: each service is on only when its variables are set.

import { describe, expect, it, vi } from "vitest";

import { servicesFromEnv } from "./config";

const RESEND = { RESEND_API_KEY: "re_key", MAIL_FROM: "Liminal Bloom <hi@liminalbloom.app>" };
const UPSTASH = { UPSTASH_REDIS_REST_URL: "https://x.upstash.io", UPSTASH_REDIS_REST_TOKEN: "tok" };
const TURNSTILE = { TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" };

describe("servicesFromEnv mail", () => {
  it("is off with an empty environment", () => {
    const c = servicesFromEnv({});
    expect(c.mail).toBe("off");
    expect(c.resend).toBeUndefined();
  });

  it("is resend only when both key and from are set", () => {
    expect(servicesFromEnv(RESEND).mail).toBe("resend");
    expect(servicesFromEnv(RESEND).resend).toEqual({ apiKey: "re_key", from: RESEND.MAIL_FROM });
    expect(servicesFromEnv({ RESEND_API_KEY: "re_key" }).mail).toBe("off");
    expect(servicesFromEnv({ MAIL_FROM: "a@b.c" }).mail).toBe("off");
  });

  it("is outbox only with E2E=1 and no VERCEL", () => {
    expect(servicesFromEnv({ E2E: "1" }).mail).toBe("outbox");
    expect(servicesFromEnv({ E2E: "1", VERCEL: "1" }).mail).toBe("off");
    expect(servicesFromEnv({ E2E: "0" }).mail).toBe("off");
  });

  it("prefers resend over the outbox", () => {
    expect(servicesFromEnv({ ...RESEND, E2E: "1" }).mail).toBe("resend");
  });
});

describe("servicesFromEnv limits", () => {
  it("is memory by default and upstash with both values", () => {
    expect(servicesFromEnv({}).limits).toBe("memory");
    expect(servicesFromEnv(UPSTASH).limits).toBe("upstash");
    expect(servicesFromEnv(UPSTASH).upstash).toEqual({ url: "https://x.upstash.io", token: "tok" });
    expect(servicesFromEnv({ UPSTASH_REDIS_REST_URL: "https://x.upstash.io" }).limits).toBe("memory");
  });

  it("warns about memory limits only in production", () => {
    expect(servicesFromEnv({}).warnings).toEqual([]);
    expect(servicesFromEnv({ NODE_ENV: "production" }).warnings).toHaveLength(1);
    expect(servicesFromEnv({ NODE_ENV: "production", ...UPSTASH }).warnings).toEqual([]);
  });

  it("logs console.error, not a throw, when production has no Upstash", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => servicesFromEnv({ NODE_ENV: "production" })).not.toThrow();
    expect(log).toHaveBeenCalledTimes(1);
    servicesFromEnv({ NODE_ENV: "production", ...UPSTASH });
    servicesFromEnv({});
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
});

describe("servicesFromEnv captcha", () => {
  it("is on only with both keys", () => {
    expect(servicesFromEnv(TURNSTILE).captcha).toEqual({ siteKey: "site", secretKey: "secret" });
    expect(servicesFromEnv({}).captcha).toBeUndefined();
  });

  it("warns and stays off with one key", () => {
    const secretOnly = servicesFromEnv({ TURNSTILE_SECRET_KEY: "secret" });
    expect(secretOnly.captcha).toBeUndefined();
    expect(secretOnly.warnings).toHaveLength(1);
    expect(servicesFromEnv({ TURNSTILE_SITE_KEY: "site" }).captcha).toBeUndefined();
  });
});

describe("servicesFromEnv origins and cleaning", () => {
  it("passes the cookie domain and origins when set", () => {
    const c = servicesFromEnv({
      AUTH_COOKIE_DOMAIN: ".liminalbloom.app",
      SCHEDULE_APP_URL: "http://localhost:3001",
      BETTER_AUTH_URL: "http://localhost:3000",
    });
    expect(c.cookieDomain).toBe(".liminalbloom.app");
    expect(c.scheduleOrigin).toBe("http://localhost:3001");
    expect(c.appOrigin).toBe("http://localhost:3000");
    expect(servicesFromEnv({}).cookieDomain).toBeUndefined();
  });

  it("cleans pasted values and treats blank as unset", () => {
    expect(servicesFromEnv({ RESEND_API_KEY: ' "re_key"\n', MAIL_FROM: " a@b.c " }).resend).toEqual({ apiKey: "re_key", from: "a@b.c" });
    expect(servicesFromEnv({ RESEND_API_KEY: "   ", MAIL_FROM: "a@b.c" }).mail).toBe("off");
    expect(servicesFromEnv({ AUTH_COOKIE_DOMAIN: "" }).cookieDomain).toBeUndefined();
  });
});
