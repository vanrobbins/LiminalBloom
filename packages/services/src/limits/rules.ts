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

/** App-level limits. Keys are chosen by the caller (user id, email, inviter). */
export const appRules = {
  /** Send the link again: 1 a minute and 5 a day, per user or email. */
  sendLinkMinute: { name: "send-link-min", max: 1, windowSec: 60 },
  sendLinkDay: { name: "send-link-day", max: 5, windowSec: DAY },
  /** Send the link again, signed out: 3 an hour per IP, the same as Better Auth's HTTP rule on /send-verification-email (a server action skips that rule). */
  sendLinkIpHour: { name: "send-link-ip", max: 3, windowSec: HOUR },
  /** Invitation emails: 50 a day per inviter. */
  inviteEmailsDay: { name: "invite-mail-day", max: 50, windowSec: DAY },
  /** Schedule saves (store and, in 0.8.4b, personal): 60 a minute per user. */
  scheduleSaveMinute: { name: "schedule-save", max: 60, windowSec: 60 },
  /** Creating, renaming or deleting a personal schedule: 10 an hour per user. */
  planEditHour: { name: "plan-edit", max: 10, windowSec: HOUR },
  /** Sharing, changing a role or removing a share on a personal schedule: 30 an hour per user. */
  planShareHour: { name: "plan-share", max: 30, windowSec: HOUR },
  /** Share emails: 20 a day per sharer (new share rows only), so one account cannot spend the global mail budget. */
  planShareMailDay: { name: "plan-share-mail", max: 20, windowSec: DAY },
} satisfies Record<string, Rule>;
