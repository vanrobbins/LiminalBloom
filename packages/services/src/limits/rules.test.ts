import { describe, expect, it } from "vitest";

import { appRules, authRules, autoBuildRule, signInFailRules } from "./rules";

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

  it("Auto-Build's per-minute rule is 6, relaxed only in the e2e outbox mode", () => {
    expect(autoBuildRule("resend")).toMatchObject({ name: "auto-build-min", max: 6, windowSec: 60 });
    expect(autoBuildRule("off").max).toBe(6);
    expect(autoBuildRule("outbox").max).toBe(1000);
  });

  it("sizes the app limits", () => {
    expect(appRules.scheduleSaveMinute).toMatchObject({ max: 60, windowSec: 60 });
    expect(appRules.inviteEmailsDay).toMatchObject({ max: 50, windowSec: 86_400 });
    expect(appRules.autoBuildMinute).toMatchObject({ max: 6, windowSec: 60 });
    expect(appRules.sendLinkMinute).toMatchObject({ max: 1, windowSec: 60 });
    expect(appRules.sendLinkDay).toMatchObject({ max: 5, windowSec: 86_400 });
  });

  it("sign-in failures: 10 per 15 minutes per email+IP, 100 an hour per email, relaxed only in the e2e outbox mode, fail-closed", () => {
    expect(signInFailRules("resend").tight).toMatchObject({ max: 10, windowSec: 900, failClosed: true });
    expect(signInFailRules("resend").loose).toMatchObject({ max: 100, windowSec: 3600, failClosed: true });
    expect(signInFailRules("off").tight.max).toBe(10);
    expect(signInFailRules("off").loose.max).toBe(100);
    expect(signInFailRules("outbox").tight.max).toBe(1000);
    expect(signInFailRules("outbox").loose.max).toBe(10_000);
    expect(signInFailRules("resend").tight.name).not.toBe(signInFailRules("resend").loose.name);
  });

  it("auth app rules fail closed; the others stay fail-open", () => {
    for (const rule of [appRules.sendLinkMinute, appRules.sendLinkDay, appRules.sendLinkIpHour, appRules.totpUsed]) expect(rule).toMatchObject({ failClosed: true });
    for (const rule of [appRules.inviteEmailsDay, appRules.planShareMailDay, appRules.scheduleSaveMinute, appRules.autoBuildMinute]) expect(rule).not.toHaveProperty("failClosed");
  });
});

describe("account rules (0.8.10.5)", () => {
  it("pins Delete account at 5 an hour and Download my data at 3 a day", () => {
    expect(appRules.accountDeleteHour).toMatchObject({ max: 5, windowSec: 3600 });
    expect(appRules.dataExportDay).toMatchObject({ max: 3, windowSec: 86_400 });
  });
});
