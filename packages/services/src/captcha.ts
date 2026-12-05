// Turnstile on Better Auth (0.8.4 spec 5). `expectedAction` is one value per plugin instance, so sign-up and
// reset get two instances (proven in E0). No `server-only`: lib/auth.ts reaches this under the Better Auth CLI.

import { captcha } from "better-auth/plugins/captcha";

import type { ServicesConfig } from "./config";

/** Two instances when Turnstile is on, none when it is off. `siteVerifyURLOverride` is for tests only. */
export function captchaPlugins(config: Pick<ServicesConfig, "captcha">, siteVerifyURLOverride?: string): ReturnType<typeof captcha>[] {
  if (!config.captcha) return [];
  const base = { provider: "cloudflare-turnstile" as const, secretKey: config.captcha.secretKey, siteVerifyURLOverride };
  const signUp = captcha({ ...base, endpoints: ["/sign-up/email"], expectedAction: "sign-up" });
  const reset = { ...captcha({ ...base, endpoints: ["/request-password-reset"], expectedAction: "reset" }), id: "captcha-reset" as "captcha" };
  return [signUp, reset];
}
