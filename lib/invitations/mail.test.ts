// What emailInvitation answers (0.8.4 spec 4.3): true sent, "limited" over a cap, false off or failed, and it never throws.

import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  mailer: { mode: "outbox" as "outbox" | "off", send: vi.fn() },
  limiter: { limit: vi.fn() },
}));
vi.mock("@/lib/auth", () => auth);
vi.mock("server-only", () => ({}));

import { emailInvitation } from "./mail";

const build = (url: string) => ({ to: "a@b.co", subject: "s", text: url, html: url, kind: "invite-store" as const, url });

beforeEach(() => {
  vi.clearAllMocks();
  auth.mailer.mode = "outbox";
  auth.limiter.limit.mockResolvedValue({ ok: true, retryAfterMs: 0 });
  auth.mailer.send.mockResolvedValue({ sent: true });
});

describe("emailInvitation", () => {
  it("sends the link and answers true", async () => {
    expect(await emailInvitation("u1", build, "abc")).toBe(true);
    expect(auth.limiter.limit).toHaveBeenCalledWith("invite-mail:u1", expect.objectContaining({ max: 50 }));
    expect(auth.mailer.send.mock.calls[0][0].url).toMatch(/\/invite\/abc$/);
  });

  it("answers false and sends nothing when mail is off", async () => {
    auth.mailer.mode = "off";
    expect(await emailInvitation("u1", build, "abc")).toBe(false);
    expect(auth.mailer.send).not.toHaveBeenCalled();
  });

  it("answers limited, sending nothing, when the inviter is over 50 a day", async () => {
    auth.limiter.limit.mockResolvedValue({ ok: false, retryAfterMs: 1000 });
    expect(await emailInvitation("u1", build, "abc")).toBe("limited");
    expect(auth.mailer.send).not.toHaveBeenCalled();
  });

  it.each([
    [{ sent: false, reason: "limited" }, "limited"],
    [{ sent: false, reason: "busy" }, false],
    [{ sent: false, reason: "failed" }, false],
  ])("maps a refused send %j to %j", async (result, expected) => {
    auth.mailer.send.mockResolvedValue(result);
    expect(await emailInvitation("u1", build, "abc")).toBe(expected);
  });

  it("answers false when the mailer or limiter throws", async () => {
    auth.mailer.send.mockRejectedValue(new Error("boom"));
    expect(await emailInvitation("u1", build, "abc")).toBe(false);
    auth.limiter.limit.mockRejectedValue(new Error("boom"));
    expect(await emailInvitation("u1", build, "abc")).toBe(false);
  });
});
