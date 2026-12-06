import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  holder: vi.fn(async () => ({ id: "u1", name: "Van", email: "van@example.com" })),
  password: vi.fn(async (): Promise<string> => "ok"),
  limit: vi.fn(async () => ({ ok: true, retryAfterMs: 0 })),
  exportData: vi.fn(async () => ({ exportedAt: "2026-12-07T10:00:00.000Z", profile: { name: "Van" } })),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/current-member", () => ({ requireAccountHolder: m.holder }));
vi.mock("@/lib/stores/check-password", () => ({ checkPassword: m.password }));
vi.mock("@/lib/auth", () => ({ limiter: { limit: m.limit } }));
vi.mock("@/lib/account/export", () => ({ exportMyData: m.exportData }));

import { downloadMyDataAction } from "./export-actions";

beforeEach(() => {
  vi.clearAllMocks();
  m.password.mockResolvedValue("ok");
  m.limit.mockResolvedValue({ ok: true, retryAfterMs: 0 });
});

describe("downloadMyDataAction", () => {
  it("returns the JSON and a dated file name for the session's own person", async () => {
    const reply = await downloadMyDataAction("pw");
    expect(reply).toMatchObject({ status: "ok", filename: "liminal-bloom-2026-12-07.json" });
    expect(JSON.parse((reply as { json: string }).json)).toMatchObject({ profile: { name: "Van" } });
    expect(m.exportData).toHaveBeenCalledWith("u1");
  });

  it("a wrong or locked password returns nothing and spends no export", async () => {
    for (const result of ["password", "locked", "failed"]) {
      m.password.mockResolvedValue(result);
      expect(await downloadMyDataAction("bad")).toMatchObject({ status: "refused" });
    }
    expect(m.limit).not.toHaveBeenCalled();
    expect(m.exportData).not.toHaveBeenCalled();
  });

  it("counts the day after the password, and the fourth in a day is refused", async () => {
    m.limit.mockResolvedValue({ ok: false, retryAfterMs: 1 });
    expect(await downloadMyDataAction("pw")).toEqual({ status: "refused", message: "You can download your data 3 times a day. Try again tomorrow." });
    expect(m.limit).toHaveBeenCalledWith("data-export:u1", expect.objectContaining({ max: 3 }));
    expect(m.exportData).not.toHaveBeenCalled();
  });

  it("refuses an empty or odd password before anything is checked", async () => {
    for (const bad of ["", 5, undefined]) expect(await downloadMyDataAction(bad)).toMatchObject({ status: "refused" });
    expect(m.password).not.toHaveBeenCalled();
  });
});
