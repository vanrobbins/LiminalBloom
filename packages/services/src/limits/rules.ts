// The limits of 0.8.4 spec section 6. Better Auth paths go in `authRules` (its `customRules`: a rule replaces the
// default for that path); app actions use `appRules` through `limiter.limit(key, rule)`.

import type { MailMode } from "../config";
import type { Rule } from "./types";

const HOUR = 3600;
const DAY = 86_400;

/** Sign-up per IP: 5 an hour. e2e signs up many accounts from a few fixed IPs, so the outbox mode (E2E=1 only) allows 500. */
export const SIGN_UP_PER_HOUR = 5;
export const SIGN_UP_PER_HOUR_E2E = 500;

/**
 * Password sign-in per IP: 3 every 10 seconds, Better Auth's own default for `/sign-in*` (restated here so the number is
 * pinned and visible). e2e runs every sign-in spec for one worker from one fixed IP, so a few fast tests in a row pass
 * the 3; the outbox mode (E2E=1 only, never on Vercel) allows 100. Other `/sign-in/*` paths keep the default.
 */
export const SIGN_IN_PER_10_SECONDS = 3;
export const SIGN_IN_PER_10_SECONDS_E2E = 100;

/**
 * Password sign-in guess limits, beside the per-IP rule. They count only FAILED sign-ins (a success never counts, and
 * anyone posting a victim's email cannot lock them out of a different IP): `tight` is per email and IP, 10 per
 * 15 minutes; `loose` is per email across all IPs, 100 an hour, to stop guesses spread over many addresses. The
 * outbox mode (E2E=1 only) relaxes both so repeated failed sign-ins in one spec are unaffected.
 */
export function signInFailRules(mail: MailMode): { tight: Rule; loose: Rule } {
  const e2e = mail === "outbox";
  return {
    tight: { name: "sign-in-fail-ip", max: e2e ? 1000 : 10, windowSec: 900, failClosed: true },
    loose: { name: "sign-in-fail-email", max: e2e ? 10_000 : 100, windowSec: HOUR, failClosed: true },
  };
}

/** A TOTP code that was accepted is remembered for this long: Better Auth's window is +-1 step of 30 s, so about 90 s. */
export const TOTP_USED_SECONDS = 90;

/** Better Auth `rateLimit.customRules`, keyed by path. `window` is seconds. */
export function authRules(mail: MailMode): Record<string, { window: number; max: number }> {
  return {
    "/sign-in/email": { window: 10, max: mail === "outbox" ? SIGN_IN_PER_10_SECONDS_E2E : SIGN_IN_PER_10_SECONDS },
    "/sign-up/email": { window: HOUR, max: mail === "outbox" ? SIGN_UP_PER_HOUR_E2E : SIGN_UP_PER_HOUR },
    "/request-password-reset": { window: HOUR, max: 3 },
    "/send-verification-email": { window: HOUR, max: 3 },
    "/two-factor/send-otp": { window: 600, max: 3 },
  };
}

/** Auto-Build per minute per person; the outbox mode (E2E=1 only, never on Vercel) allows 1000 so a spec's many builds are unaffected. */
export const AUTO_BUILD_PER_MINUTE = 6;
export const AUTO_BUILD_PER_MINUTE_E2E = 1000;
export function autoBuildRule(mail: MailMode): Rule {
  return { ...appRules.autoBuildMinute, max: mail === "outbox" ? AUTO_BUILD_PER_MINUTE_E2E : AUTO_BUILD_PER_MINUTE };
}

/** App-level limits. Keys are chosen by the caller (user id, email, inviter). */
export const appRules = {
  /** Send the link again: 1 a minute and 5 a day, per user or email. */
  sendLinkMinute: { name: "send-link-min", max: 1, windowSec: 60, failClosed: true },
  sendLinkDay: { name: "send-link-day", max: 5, windowSec: DAY, failClosed: true },
  /** Send the link again, signed out: 3 an hour per IP, the same as Better Auth's HTTP rule on /send-verification-email (a server action skips that rule). */
  sendLinkIpHour: { name: "send-link-ip", max: 3, windowSec: HOUR, failClosed: true },
  /** Invitation emails: 50 a day per inviter. */
  inviteEmailsDay: { name: "invite-mail-day", max: 50, windowSec: DAY },
  /** Schedule saves (store and, in 0.8.4b, personal): 60 a minute per user. */
  scheduleSaveMinute: { name: "schedule-save", max: 60, windowSec: 60 },
  /** Creating, renaming or deleting a personal schedule: 10 an hour per user. */
  planEditHour: { name: "plan-edit", max: 10, windowSec: HOUR },
  /** Importing Electron schedule files into a personal schedule: 10 an hour per user (one hit per Import, whatever the file count). */
  planImportHour: { name: "plan-import", max: 10, windowSec: HOUR },
  /** Sharing, changing a role or removing a share on a personal schedule: 30 an hour per user. */
  planShareHour: { name: "plan-share", max: 30, windowSec: HOUR },
  /** Share emails: 20 a day per sharer (new share rows only), so one account cannot spend the global mail budget. */
  planShareMailDay: { name: "plan-share-mail", max: 20, windowSec: DAY },
  /** Auto-Build requests: 6 a minute per person (a scripted loop cannot spend the store's key). Fail-open like the other non-auth rules. */
  autoBuildMinute: { name: "auto-build-min", max: AUTO_BUILD_PER_MINUTE, windowSec: 60 },
  /** Deleting a store (0.8.10): 5 an hour per person, counted before the password is checked. Fail-open like the other non-auth rules. */
  storeDeleteHour: { name: "store-delete", max: 5, windowSec: HOUR },
  /** Deleting an account (0.8.10.5): 5 an hour per person, counted before the typed email is checked. */
  accountDeleteHour: { name: "account-delete", max: 5, windowSec: HOUR },
  /** Download my data (0.8.10.5): 3 a day per person, counted after the password passes so a typo spends nothing. */
  dataExportDay: { name: "data-export", max: 3, windowSec: DAY },
  /** Importing products (0.8.11): 10 an hour per person across both import actions (one hit per Import). Fail-open like the other non-auth rules. */
  importHour: { name: "import", max: 10, windowSec: HOUR },
  /** Company and upgrade requests (0.8.11): 5 sends an hour per person; send and withdraw share it. Fail-open like the other non-auth rules. */
  companyRequestHour: { name: "company-request", max: 5, windowSec: HOUR },
  /** One use per authenticator code: `<userId>:<code>`, max 1 in 90 s. A second hit means the code was already used. */
  totpUsed: { name: "totp-used", max: 1, windowSec: TOTP_USED_SECONDS, failClosed: true },
} satisfies Record<string, Rule>;
