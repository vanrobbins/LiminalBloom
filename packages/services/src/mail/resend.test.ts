import { describe, expect, it, vi } from "vitest";

import { makeResendTransport } from "./resend";

const MAIL = { to: "a@b.c", subject: "S", text: "T", html: "<p>h</p>", kind: "verify" as const };
const CONFIG = { apiKey: "re_x", from: "LB <hi@lb.app>" };

function transportWith(send: () => Promise<{ error: { name?: string } | null }>) {
  const spy = vi.fn(send);
  return { spy, transport: makeResendTransport(CONFIG, { client: { emails: { send: spy } } }) };
}

describe("resend transport", () => {
  it("sends from, to, subject, text and html", async () => {
    const { spy, transport } = transportWith(async () => ({ error: null }));
    expect(await transport.send(MAIL)).toEqual({ sent: true });
    expect(spy).toHaveBeenCalledWith({ from: CONFIG.from, to: "a@b.c", subject: "S", text: "T", html: "<p>h</p>" });
  });

  it("maps quota and rate-limit errors to busy, the rest to failed", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const name of ["daily_quota_exceeded", "monthly_quota_exceeded", "rate_limit_exceeded"]) {
      const { transport } = transportWith(async () => ({ error: { name } }));
      expect(await transport.send(MAIL)).toEqual({ sent: false, reason: "busy" });
    }
    const { transport } = transportWith(async () => ({ error: { name: "validation_error" } }));
    expect(await transport.send(MAIL)).toEqual({ sent: false, reason: "failed" });
    log.mockRestore();
  });

  it("never throws, and builds no client until the first send", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { transport } = transportWith(async () => { throw new Error("network"); });
    expect(await transport.send(MAIL)).toEqual({ sent: false, reason: "failed" });
    log.mockRestore();
    // No client given and an empty key: `new Resend("")` throws, which must become `failed`.
    const empty = makeResendTransport({ apiKey: "", from: "x" });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await empty.send(MAIL)).toEqual({ sent: false, reason: "failed" });
    quiet.mockRestore();
  });
});
