import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  holder: vi.fn(async () => ({ id: "u1", name: "Van", email: "van@example.com" })),
  flow: vi.fn(async (): Promise<unknown> => ({ status: "deleted" })),
  signOut: vi.fn(async () => ({ headers: new Headers() })),
  apply: vi.fn(async () => undefined),
  send: vi.fn(async () => ({ sent: true })),
  after: vi.fn((work: () => Promise<void>) => void work()),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie: "x=1" }) }));
vi.mock("next/server", () => ({ after: m.after }));
vi.mock("@/lib/current-member", () => ({ requireAccountHolder: m.holder }));
vi.mock("@/lib/account/delete-flow", () => ({ confirmedAccountDelete: m.flow }));
vi.mock("@/lib/auth", () => ({ auth: { api: { signOut: m.signOut } }, mailer: { send: m.send } }));
vi.mock("@/lib/auth-cookies", () => ({ applyAuthCookies: m.apply }));

import { deleteAccountAction } from "./delete-actions";

beforeEach(() => {
  vi.clearAllMocks();
  m.flow.mockResolvedValue({ status: "deleted" });
});

describe("deleteAccountAction", () => {
  it("passes the session's own person and what was typed to the flow", async () => {
    await deleteAccountAction("van@example.com", "pw", "123456");
    expect(m.flow).toHaveBeenCalledWith(expect.objectContaining({ userId: "u1", email: "van@example.com", typedEmail: "van@example.com", password: "pw", code: "123456" }));
  });

  it("on deleted: clears the cookies and sends the account deleted mail to the old address after the answer", async () => {
    expect(await deleteAccountAction("van@example.com", "pw")).toEqual({ status: "deleted" });
    expect(m.signOut).toHaveBeenCalled();
    expect(m.apply).toHaveBeenCalled();
    expect(m.send).toHaveBeenCalledWith(expect.objectContaining({ kind: "account-deleted", to: "van@example.com" }));
  });

  it("on a refusal or a block: no cookies cleared and no mail", async () => {
    for (const reply of [{ status: "refused", message: "no" }, { status: "blocked", blockers: { owns: ["A"], onlyManager: [], onlyMember: [], lastAdmin: false, paused: [] } }]) {
      m.flow.mockResolvedValue(reply);
      expect(await deleteAccountAction("van@example.com", "pw")).toEqual(reply);
    }
    expect(m.signOut).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });

  it("an odd input is refused before the flow is asked", async () => {
    expect(await deleteAccountAction({ a: 1 }, "pw")).toMatchObject({ status: "refused" });
    expect(await deleteAccountAction("a@b.c", 5)).toMatchObject({ status: "refused" });
    expect(m.flow).not.toHaveBeenCalled();
  });

  it("still answers deleted when clearing the cookies fails", async () => {
    m.signOut.mockRejectedValueOnce(new Error("no cookie"));
    expect(await deleteAccountAction("van@example.com", "pw")).toEqual({ status: "deleted" });
    expect(m.send).toHaveBeenCalled();
  });
});
