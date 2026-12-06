// The order of Delete account's steps, with every dependency stood in: the limit first, the typed email before anything
// is read, blockers before the password, the password before the code, the code before the delete.

import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  limit: vi.fn(async () => ({ ok: true, retryAfterMs: 0 })),
  blockers: vi.fn(async () => ({ owns: [] as string[], onlyManager: [] as string[], onlyMember: [] as string[], lastAdmin: false })),
  fresh: vi.fn(async () => false),
  password: vi.fn(async () => "ok" as string),
  app: vi.fn(async () => false),
  code: vi.fn(async () => "ok" as string),
  del: vi.fn(async () => ({ status: "deleted" as "deleted" | "changed" })),
}));

vi.mock("@/lib/auth", () => ({ limiter: { limit: m.limit } }));
vi.mock("@/lib/stores/check-password", () => ({ checkPassword: m.password }));
vi.mock("@/lib/two-factor/fresh-proof", () => ({ needsFreshProof: m.fresh }));
vi.mock("@/lib/two-factor/has-second-factor", () => ({ hasAuthenticatorApp: m.app }));
vi.mock("./blockers", () => ({ accountBlockers: m.blockers }));
vi.mock("./check-code", () => ({ checkAuthenticatorCode: m.code }));
vi.mock("./delete", () => ({ deleteAccount: m.del }));

import { confirmedAccountDelete } from "./delete-flow";

const base = { userId: "u1", email: "van@example.com", typedEmail: "Van@Example.com", password: "pw", headers: new Headers() };

beforeEach(() => {
  vi.clearAllMocks();
  m.limit.mockResolvedValue({ ok: true, retryAfterMs: 0 });
  m.blockers.mockResolvedValue({ owns: [], onlyManager: [], onlyMember: [], lastAdmin: false });
  m.fresh.mockResolvedValue(false);
  m.password.mockResolvedValue("ok");
  m.app.mockResolvedValue(false);
  m.code.mockResolvedValue("ok");
  m.del.mockResolvedValue({ status: "deleted" });
});

describe("confirmedAccountDelete", () => {
  it("deletes after every step passes", async () => {
    expect(await confirmedAccountDelete(base)).toEqual({ status: "deleted" });
    expect(m.del).toHaveBeenCalledWith({ id: "u1", email: "van@example.com" });
  });

  it("counts the hour first: over the limit reads nothing", async () => {
    m.limit.mockResolvedValue({ ok: false, retryAfterMs: 1 });
    expect(await confirmedAccountDelete(base)).toMatchObject({ status: "refused", message: "Too many tries this hour. Try again later." });
    expect(m.blockers).not.toHaveBeenCalled();
    expect(m.password).not.toHaveBeenCalled();
  });

  it("checks the typed email before the password is asked", async () => {
    expect(await confirmedAccountDelete({ ...base, typedEmail: "other@example.com" })).toMatchObject({ status: "refused", field: "email" });
    expect(m.password).not.toHaveBeenCalled();
    expect(m.del).not.toHaveBeenCalled();
  });

  it("answers blocked with the names before the password is asked, and deletes nothing", async () => {
    m.blockers.mockResolvedValue({ owns: ["Acme"], onlyManager: [], onlyMember: [], lastAdmin: false });
    expect(await confirmedAccountDelete(base)).toMatchObject({ status: "blocked", blockers: { owns: ["Acme"] } });
    expect(m.password).not.toHaveBeenCalled();
    expect(m.del).not.toHaveBeenCalled();
  });

  it("refuses an admin without a fresh proof before the password, and a wrong or locked password", async () => {
    m.fresh.mockResolvedValue(true);
    expect(await confirmedAccountDelete(base)).toMatchObject({ status: "refused", message: expect.stringContaining("Confirm it's you") });
    expect(m.password).not.toHaveBeenCalled();
    m.fresh.mockResolvedValue(false);
    m.password.mockResolvedValue("password");
    expect(await confirmedAccountDelete(base)).toMatchObject({ field: "password" });
    m.password.mockResolvedValue("locked");
    expect(await confirmedAccountDelete(base)).toMatchObject({ message: expect.stringContaining("Too many wrong tries") });
    expect(m.del).not.toHaveBeenCalled();
  });

  it("asks for a code only when the authenticator app is on, and checks it after the password", async () => {
    expect(await confirmedAccountDelete(base)).toEqual({ status: "deleted" });
    expect(m.code).not.toHaveBeenCalled();
    m.del.mockClear();
    m.app.mockResolvedValue(true);
    expect(await confirmedAccountDelete(base)).toMatchObject({ field: "code" });
    m.code.mockResolvedValue("code");
    expect(await confirmedAccountDelete({ ...base, code: "123456" })).toMatchObject({ field: "code", message: "That code isn't right." });
    expect(m.del).not.toHaveBeenCalled();
    m.code.mockResolvedValue("ok");
    expect(await confirmedAccountDelete({ ...base, code: " 123456 " })).toEqual({ status: "deleted" });
    expect(m.code).toHaveBeenLastCalledWith(base.headers, "u1", "123456");
  });

  it("a delete that comes back changed is blocked with the words when a blocker can now be read, else changed", async () => {
    m.del.mockResolvedValue({ status: "changed" });
    m.blockers.mockResolvedValueOnce({ owns: [], onlyManager: [], onlyMember: [], lastAdmin: false }).mockResolvedValueOnce({ owns: ["Acme"], onlyManager: [], onlyMember: [], lastAdmin: false });
    expect(await confirmedAccountDelete(base)).toMatchObject({ status: "blocked" });
    expect(await confirmedAccountDelete(base)).toMatchObject({ status: "refused", message: expect.stringContaining("Something changed") });
  });
});
