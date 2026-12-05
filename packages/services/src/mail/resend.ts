// Delivery through Resend. The client is built on the first send: `new Resend("")` throws, and a build or a
// test with no key must never reach it. Resend returns `{ data, error }` for API and network errors; a thrown
// error from anywhere else is caught too. Nothing here throws.

import { Resend } from "resend";

import type { Mail, SendResult, Transport } from "./types";

type ClientLike = {
  emails: {
    send(message: { from: string; to: string; subject: string; text: string; html: string }): Promise<{ error: { name?: string } | null }>;
  };
};

/** Resend's quota and rate-limit errors: our own cap is the "busy" signal the person sees. */
const BUSY = new Set(["daily_quota_exceeded", "monthly_quota_exceeded", "rate_limit_exceeded"]);

export function makeResendTransport(config: { apiKey: string; from: string }, deps: { client?: ClientLike } = {}): Transport {
  let client = deps.client;

  return {
    async send(mail: Mail): Promise<SendResult> {
      try {
        client ??= new Resend(config.apiKey) as unknown as ClientLike;
        const { error } = await client.emails.send({
          from: config.from,
          to: mail.to,
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
        });
        if (!error) return { sent: true };
        console.error("Mail: Resend refused a message.", error.name ?? "unknown");
        return { sent: false, reason: error.name && BUSY.has(error.name) ? "busy" : "failed" };
      } catch (error) {
        console.error("Mail: sending failed.", error instanceof Error ? error.message : error);
        return { sent: false, reason: "failed" };
      }
    },
  };
}
