import { describe, expect, it } from "vitest";

import { appRules, authRules, signInEmailRule } from "./rules";

describe("rules", () => {
  it("pins sign-up at 5 an hour, and 500 only in outbox mode (E2E=1)", () => {
    expect(authRules("resend")["/sign-up/email"]).toEqual({ window: 3600, max: 5 });
    expect(authRules("off")["/sign-up/email"]).toEqual({ window: 3600, max: 5 });
    expect(authRules("outbox")["/sign-up/email"]).toEqual({ window: 3600, max: 500 });
  });

  it("pins password sign-in at Better Auth's default 3 per 10 seconds, and 100 only in outbox mode (E2E=1)", () => {
    expect(authRules("resend")["/sign-in/email"]).toEqual({ window: 10, max: 3 });
    expect(authRules("off")["/sign-in/email"]).toEqual({ window: 10, max: 3 });
    expect(authRules("outbox")["/sign-in/email"]).toEqual({ window: 10, max: 100 });
  });

  it("limits reset, confirm-link and emailed-code requests per spec section 6", () => {
    const rules = authRules("off");
    expect(rules["/request-password-reset"]).toEqual({ window: 3600, max: 3 });
    expect(rules["/send-verification-email"]).toEqual({ window: 3600, max: 3 });
    expect(rules["/two-factor/send-otp"]).toEqual({ window: 600, max: 3 });
  });

  it("sizes the app limits", () => {
    expect(appRules.scheduleSaveMinute).toMatchObject({ max: 60, windowSec: 60 });
    expect(appRules.inviteEmailsDay).toMatchObject({ max: 50, windowSec: 86_400 });
    expect(appRules.sendLinkMinute).toMatchObject({ max: 1, windowSec: 60 });
    expect(appRules.sendLinkDay).toMatchObject({ max: 5, windowSec: 86_400 });
  });

  it("sign-in per account: 10 per 15 minutes, relaxed only in the e2e outbox mode, fail-closed", () => {
    expect(signInEmailRule("resend")).toMatchObject({ max: 10, windowSec: 900, failClosed: true });
    expect(signInEmailRule("off").max).toBe(10);
    expect(signInEmailRule("outbox").max).toBe(1000);
  });

  it("auth app rules fail closed; the others stay fail-open", () => {
    for (const rule of [appRules.sendLinkMinute, appRules.sendLinkDay, appRules.sendLinkIpHour, appRules.totpUsed]) expect(rule).toMatchObject({ failClosed: true });
    for (const rule of [appRules.inviteEmailsDay, appRules.planShareMailDay, appRules.scheduleSaveMinute]) expect(rule).not.toHaveProperty("failClosed");
  });
});
