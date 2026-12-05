import "server-only";

import type { ServicesConfig } from "../config";
import type { Limiter } from "../limits/types";
import { guardTransport } from "./guard";
import { makeOutboxTransport, type OutboxRow } from "./outbox";
import { makeResendTransport } from "./resend";
import type { Mailer } from "./types";

export * from "./templates";
export type { Mail, MailKind, MailRefusal, Mailer, SendResult } from "./types";
export type { OutboxRow } from "./outbox";

/**
 * The mailer for this run: Resend (behind the caps), the e2e outbox, or off. `send` never throws and is awaited
 * by default; a caller that wants it after the response wraps the call itself. Reads no env.
 * `insertOutbox` is the app's insert into `verification`, needed only in outbox mode.
 */
export function makeMailer(
  config: Pick<ServicesConfig, "mail" | "resend">,
  deps: { limiter: Limiter; insertOutbox?: (row: OutboxRow) => Promise<void> },
): Mailer {
  if (config.mail === "resend" && config.resend) {
    return { mode: "resend", send: guardTransport(deps.limiter, makeResendTransport(config.resend)).send };
  }
  if (config.mail === "outbox" && deps.insertOutbox) {
    // No caps in the outbox: e2e sends far more than 90 mails a day to a handful of addresses.
    return { mode: "outbox", send: makeOutboxTransport({ insert: deps.insertOutbox }).send };
  }
  return { mode: "off", send: async () => ({ sent: false, reason: "off" }) };
}
