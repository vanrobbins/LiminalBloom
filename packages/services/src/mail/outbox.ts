// The e2e mailer: each mail becomes a `verification` row the tests read with SQL (0.8.4 spec section 3.1).
// The package has no database, so the app passes `insert`. Runs only with E2E=1 off Vercel (see config.ts).

import type { Mail, SendResult, Transport } from "./types";

export type OutboxRow = { id: string; identifier: string; value: string; expiresAt: Date };

export function makeOutboxTransport(deps: {
  insert: (row: OutboxRow) => Promise<void>;
  now?: () => number;
  uuid?: () => string;
}): Transport {
  const now = deps.now ?? Date.now;
  const uuid = deps.uuid ?? (() => crypto.randomUUID());

  return {
    async send(mail: Mail): Promise<SendResult> {
      try {
        await deps.insert({
          id: `e2e-mail:${uuid()}`,
          identifier: `e2e-mail:${mail.to.toLowerCase()}`,
          value: JSON.stringify({ subject: mail.subject, text: mail.text, url: mail.url ?? null, kind: mail.kind }),
          expiresAt: new Date(now() + 60 * 60 * 1000),
        });
        return { sent: true };
      } catch (error) {
        console.error("Mail: outbox insert failed.", error instanceof Error ? error.message : error);
        return { sent: false, reason: "failed" };
      }
    },
  };
}
