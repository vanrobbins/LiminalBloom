// Caps in front of a transport, so one address can't be mail-bombed and the Resend free tier (100 a day)
// is never reached: 5 an hour and 20 a day per recipient, 90 a day for everything. Counted through the
// Limiter, so they are shared across instances when Upstash is on. Never throws.

import type { Limiter, Rule } from "../limits/types";
import type { Mail, SendResult, Transport } from "./types";

const HOUR = 3600;
const DAY = 86_400;

export const MAIL_CAPS = {
  recipientHour: { name: "mail-to-hour", max: 5, windowSec: HOUR },
  recipientDay: { name: "mail-to-day", max: 20, windowSec: DAY },
  allDay: { name: "mail-all-day", max: 90, windowSec: DAY },
} satisfies Record<string, Rule>;

export function guardTransport(limiter: Limiter, inner: Transport): Transport {
  return {
    async send(mail: Mail): Promise<SendResult> {
      try {
        const to = mail.to.trim().toLowerCase();
        if (!(await limiter.limit(to, MAIL_CAPS.recipientHour)).ok) return { sent: false, reason: "limited" };
        if (!(await limiter.limit(to, MAIL_CAPS.recipientDay)).ok) return { sent: false, reason: "limited" };
        if (!(await limiter.limit("all", MAIL_CAPS.allDay)).ok) return { sent: false, reason: "busy" };
        return await inner.send(mail);
      } catch (error) {
        console.error("Mail: guard failed.", error instanceof Error ? error.message : error);
        return { sent: false, reason: "failed" };
      }
    },
  };
}
