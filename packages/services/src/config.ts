// Which outside services are on, decided once from the environment (0.8.4 spec §3.1).
//
// This is the only file that turns env into config: it takes a plain record, so tests pass
// objects and nothing in the package reads `process.env`. Every service is off until its
// variables are set; nothing in build, unit, DB or e2e needs a key.
//
// Gates (spec §3.1):
//   mail      resend when RESEND_API_KEY + MAIL_FROM; else outbox when E2E=1 and no VERCEL; else off
//   limits    upstash when UPSTASH_REDIS_REST_URL + _TOKEN; else memory (per instance)
//   captcha   Turnstile when TURNSTILE_SITE_KEY + _SECRET_KEY; one without the other stays off
//   cookies   AUTH_COOKIE_DOMAIN set = shared domain; unset = host-only cookie
//   schedule  SCHEDULE_APP_URL set = schedule links and return; unset = none

import type { Env } from "./env";
import { cleanEnv } from "./env";

export { cleanEnv };

export type MailMode = "resend" | "outbox" | "off";
export type LimitsMode = "upstash" | "memory";

export type ServicesConfig = {
  mail: MailMode;
  resend?: { apiKey: string; from: string };
  limits: LimitsMode;
  upstash?: { url: string; token: string };
  captcha?: { siteKey: string; secretKey: string };
  cookieDomain?: string;
  scheduleOrigin?: string;
  /** The app's own origin (BETTER_AUTH_URL), for links in mail. */
  appOrigin?: string;
  /** Problems worth one log line at startup; the caller logs them. */
  warnings: string[];
};

function read(env: Env, name: string): string | undefined {
  const value = env[name];
  if (value === undefined) return undefined;
  const cleaned = cleanEnv(value);
  return cleaned === "" ? undefined : cleaned;
}

export function servicesFromEnv(env: Env): ServicesConfig {
  const warnings: string[] = [];

  const apiKey = read(env, "RESEND_API_KEY");
  const from = read(env, "MAIL_FROM");
  const resend = apiKey && from ? { apiKey, from } : undefined;
  // The outbox exists for local Playwright only: Vercel always sets VERCEL, so it can't run there.
  const mail: MailMode = resend ? "resend" : read(env, "E2E") === "1" && !read(env, "VERCEL") ? "outbox" : "off";

  const url = read(env, "UPSTASH_REDIS_REST_URL");
  const token = read(env, "UPSTASH_REDIS_REST_TOKEN");
  const upstash = url && token ? { url, token } : undefined;
  if (!upstash && read(env, "NODE_ENV") === "production") {
    const message = "Limits are per serverless instance: UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are not both set.";
    warnings.push(message);
    // Logged as an error so it shows in the production log; the start is not refused (a missing env must not take the site down).
    console.error(message);
  }

  const siteKey = read(env, "TURNSTILE_SITE_KEY");
  const secretKey = read(env, "TURNSTILE_SECRET_KEY");
  if (Boolean(siteKey) !== Boolean(secretKey)) {
    warnings.push("Turnstile stays off: TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must both be set.");
  }

  return {
    mail,
    resend,
    limits: upstash ? "upstash" : "memory",
    upstash,
    captcha: siteKey && secretKey ? { siteKey, secretKey } : undefined,
    cookieDomain: read(env, "AUTH_COOKIE_DOMAIN"),
    scheduleOrigin: read(env, "SCHEDULE_APP_URL"),
    appOrigin: read(env, "BETTER_AUTH_URL"),
    warnings,
  };
}
