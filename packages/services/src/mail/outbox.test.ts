import { describe, expect, it } from "vitest";

import { makeOutboxTransport, type OutboxRow } from "./outbox";

describe("outbox transport", () => {
  it("writes a verification-shaped row: ids, lowercased identifier, JSON value, one hour", async () => {
    const rows: OutboxRow[] = [];
    const outbox = makeOutboxTransport({ insert: async (r) => void rows.push(r), now: () => 1_000, uuid: () => "abc" });
    const result = await outbox.send({ to: "Sam@Store.com", subject: "S", text: "T", html: "<p>", kind: "reset", url: "http://l/x" });

    expect(result).toEqual({ sent: true });
    expect(rows).toEqual([
      {
        id: "e2e-mail:abc",
        identifier: "e2e-mail:sam@store.com",
        value: JSON.stringify({ subject: "S", text: "T", url: "http://l/x", kind: "reset" }),
        expiresAt: new Date(1_000 + 3_600_000),
      },
    ]);
  });

  it("answers failed instead of throwing when the insert fails", async () => {
    const outbox = makeOutboxTransport({ insert: async () => { throw new Error("db"); } });
    const mail = { to: "a@b.c", subject: "S", text: "T", html: "h", kind: "verify" as const };
    expect(await outbox.send(mail)).toEqual({ sent: false, reason: "failed" });
  });
});
