// The limits of 0.8.4 spec section 6. Better Auth paths go in `authRules` (its `customRules`: a rule replaces the
// default for that path); app actions use `appRules` through `limiter.limit(key, rule)`.

import type { MailMode } from "../config";
import type { Rule } from "./types";

const HOUR = 3600;
const DAY = 86_400;

/** Sign-up per IP: 5 an hour. e2e signs up many accounts from a few fixed IPs, so the outbox mode (E2E=1 only) allows 500. */
export const SIGN_UP_PER_HOUR = 5;
export const SIGN_UP_PER_HOUR_E2E = 500;

/** Better Auth `rateLimit.customRules`, keyed by path. `window` is seconds. */
export function authRules(mail: MailMode): Record<string, { window: number; max: number }> {
  return {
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
  /** Invitation emails: 50 a day per inviter. */
  inviteEmailsDay: { name: "invite-mail-day", max: 50, windowSec: DAY },
  /** Schedule saves (store and, in 0.8.4b, personal): 60 a minute per user. */
  scheduleSaveMinute: { name: "schedule-save", max: 60, windowSec: 60 },
} satisfies Record<string, Rule>;
