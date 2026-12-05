import { describe, expect, it, vi } from "vitest";

import { makeMemoryLimiter } from "../limits/memory";
import { guardTransport } from "./guard";
import type { Mail, Transport } from "./types";

const mail = (to: string): Mail => ({ to, subject: "s", text: "t", html: "h", kind: "verify" });
const okTransport = (): Transport & { send: ReturnType<typeof vi.fn> } => ({ send: vi.fn(async () => ({ sent: true as const })) });

describe("mail guard", () => {
  it("allows 5 an hour to one address, case-insensitively, then refuses as limited", async () => {
    const inner = okTransport();
    const guard = guardTransport(makeMemoryLimiter({ now: () => 0 }), inner);
    for (let i = 0; i < 5; i++) expect(await guard.send(mail(i % 2 ? "A@x.com" : "a@x.com"))).toEqual({ sent: true });
    expect(await guard.send(mail("a@x.com"))).toEqual({ sent: false, reason: "limited" });
    expect(inner.send).toHaveBeenCalledTimes(5);
    expect(await guard.send(mail("b@x.com"))).toEqual({ sent: true });
  });

  it("allows 20 a day to one address", async () => {
    let t = 0;
    const inner = okTransport();
    const guard = guardTransport(makeMemoryLimiter({ now: () => t }), inner);
    for (let i = 0; i < 20; i++) {
      t = i * 1_000_000 + 0; // 1000 s apart: never 5 inside an hour
      expect((await guard.send(mail("a@x.com"))).sent).toBe(true);
    }
    t = 20_000_000;
    expect(await guard.send(mail("a@x.com"))).toEqual({ sent: false, reason: "limited" });
  });

  it("refuses sign-in mail past 60 a day as busy, without touching the invite budget", async () => {
    const inner = okTransport();
    const guard = guardTransport(makeMemoryLimiter({ now: () => 0 }), inner);
    for (let i = 0; i < 60; i++) expect((await guard.send(mail(`u${i}@x.com`))).sent).toBe(true);
    expect(await guard.send(mail("one-more@x.com"))).toEqual({ sent: false, reason: "busy" });
    expect((await guard.send({ ...mail("inv@x.com"), kind: "invite-store" })).sent).toBe(true);
    expect(inner.send).toHaveBeenCalledTimes(61);
  });

  it("invites and shares share a 30 a day budget that cannot starve reset, confirm or code mail", async () => {
    const inner = okTransport();
    const guard = guardTransport(makeMemoryLimiter({ now: () => 0 }), inner);
    const kinds = ["invite-store", "invite-company", "share-schedule"] as const;
    for (let i = 0; i < 30; i++) expect((await guard.send({ ...mail(`u${i}@x.com`), kind: kinds[i % 3] })).sent).toBe(true);
    expect(await guard.send({ ...mail("more@x.com"), kind: "share-schedule" })).toEqual({ sent: false, reason: "busy" });
    for (const kind of ["verify", "reset", "sign-in-code"] as const) expect((await guard.send({ ...mail(`${kind}@x.com`), kind })).sent).toBe(true);
  });

  it("never throws, whether the limiter or the transport blows up", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const badLimiter = guardTransport({ limit: async () => { throw new Error("x"); }, peek: async () => { throw new Error("x"); } }, okTransport());
    expect(await badLimiter.send(mail("a@x.com"))).toEqual({ sent: false, reason: "failed" });
    const badInner = guardTransport(makeMemoryLimiter(), { send: async () => { throw new Error("y"); } });
    expect(await badInner.send(mail("a@x.com"))).toEqual({ sent: false, reason: "failed" });
    log.mockRestore();
  });
});
