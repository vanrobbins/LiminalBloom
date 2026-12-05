import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), send: vi.fn(), limit: vi.fn() }));

const head = vi.hoisted(() => ({ value: {} as Record<string, string> }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(head.value) }));
vi.mock("@liminal-bloom/services/limits", () => ({ appRules: { sendLinkMinute: { name: "m" }, sendLinkDay: { name: "d" }, sendLinkIpHour: { name: "ip" } } }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: mocks.getSession, sendVerificationEmail: mocks.send } }, limiter: { limit: mocks.limit } }));

import { sendConfirmLink } from "./actions";

beforeEach(() => {
  vi.clearAllMocks();
  head.value = {};
  mocks.getSession.mockResolvedValue(null);
  mocks.limit.mockResolvedValue({ ok: true, retryAfterMs: 0 });
  mocks.send.mockResolvedValue({ status: true });
});

describe("sendConfirmLink", () => {
  it("sends to the typed address when signed out, counted per address, with the sign-in notice as the landing", async () => {
    expect(await sendConfirmLink(" Van@Example.com ")).toEqual({ status: "sent" });
    expect(mocks.limit).toHaveBeenCalledWith("email:van@example.com", { name: "m" });
    expect(mocks.send.mock.calls[0][0].body).toEqual({ email: "van@example.com", callbackURL: "/sign-in?confirmed=1" });
  });

  it("uses the session's address, never the typed one", async () => {
    mocks.getSession.mockResolvedValue({ user: { id: "u1", email: "me@x.co" } });
    await sendConfirmLink("other@x.co");
    expect(mocks.send.mock.calls[0][0].body.email).toBe("me@x.co");
    expect(mocks.limit).toHaveBeenCalledWith("user:u1", { name: "m" });
  });

  it("refuses and sends nothing when over the minute or day limit", async () => {
    mocks.limit.mockResolvedValueOnce({ ok: false, retryAfterMs: 30_000 });
    expect(await sendConfirmLink("a@b.co")).toEqual({ status: "limited", retryAfterSec: 30 });
    mocks.limit.mockResolvedValueOnce({ ok: true, retryAfterMs: 0 }).mockResolvedValueOnce({ ok: false, retryAfterMs: 7_200_000 });
    expect(await sendConfirmLink("a@b.co")).toEqual({ status: "limited", retryAfterSec: 7200 });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("rejects a bad address, and reports an already confirmed one", async () => {
    expect(await sendConfirmLink("nope")).toEqual({ status: "failed" });
    mocks.send.mockRejectedValue({ body: { code: "EMAIL_ALREADY_VERIFIED" } });
    expect(await sendConfirmLink("a@b.co")).toEqual({ status: "confirmed" });
  });

  it("keeps a safe next in the callback and drops a foreign one", async () => {
    await sendConfirmLink("a@b.co", "/invite/abc");
    expect(mocks.send.mock.calls[0][0].body.callbackURL).toBe("/sign-in?confirmed=1&next=%2Finvite%2Fabc");
    await sendConfirmLink("a@b.co", "https://evil.example/x");
    expect(mocks.send.mock.calls[1][0].body.callbackURL).toBe("/sign-in?confirmed=1");
  });

  it("signed out, also counts per IP (x-forwarded-for) and refuses past it; a signed-in call is not counted by IP", async () => {
    head.value = { "x-forwarded-for": "203.0.113.9" };
    await sendConfirmLink("a@b.co");
    expect(mocks.limit).toHaveBeenCalledWith("ip:203.0.113.9", { name: "ip" });
    mocks.limit.mockImplementation(async (_key: string, rule: { name: string }) => ({ ok: rule.name !== "ip", retryAfterMs: 90_000 }));
    mocks.send.mockClear();
    expect(await sendConfirmLink("c@d.co")).toEqual({ status: "limited", retryAfterSec: 90 });
    expect(mocks.send).not.toHaveBeenCalled();
    mocks.limit.mockClear();
    mocks.getSession.mockResolvedValue({ user: { id: "u1", email: "me@x.co" } });
    await sendConfirmLink("x");
    expect(mocks.limit).not.toHaveBeenCalledWith(expect.stringContaining("ip:"), expect.anything());
  });
});
