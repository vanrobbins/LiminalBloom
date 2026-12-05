import { describe, expect, it, vi } from "vitest";

import { makeMemoryLimiter } from "../limits/memory";
import { makeMailer } from "./index";

const mail = { to: "a@b.c", subject: "S", text: "T", html: "h", kind: "verify" as const };

describe("makeMailer", () => {
  it("is off with no config, answering off without throwing", async () => {
    const mailer = makeMailer({ mail: "off" }, { limiter: makeMemoryLimiter() });
    expect(mailer.mode).toBe("off");
    expect(await mailer.send(mail)).toEqual({ sent: false, reason: "off" });
  });

  it("outbox mode inserts a row and skips the caps", async () => {
    const insert = vi.fn(async () => {});
    const mailer = makeMailer({ mail: "outbox" }, { limiter: makeMemoryLimiter(), insertOutbox: insert });
    for (let i = 0; i < 8; i++) expect(await mailer.send(mail)).toEqual({ sent: true });
    expect(insert).toHaveBeenCalledTimes(8);
  });

  it("outbox mode without an insert stays off", () => {
    expect(makeMailer({ mail: "outbox" }, { limiter: makeMemoryLimiter() }).mode).toBe("off");
  });

  it("resend mode applies the caps before any client is built", async () => {
    const limiter = { limit: vi.fn(async () => ({ ok: false, retryAfterMs: 1 })), peek: async () => ({ ok: false, retryAfterMs: 1 }) };
    const mailer = makeMailer({ mail: "resend", resend: { apiKey: "", from: "x" } }, { limiter });
    expect(mailer.mode).toBe("resend");
    expect(await mailer.send(mail)).toEqual({ sent: false, reason: "limited" });
  });
});
