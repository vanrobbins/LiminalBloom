// The last-seen beacon: always a bare 204, and it only touches last seen for a signed-in caller from our own origin.

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ member: { current: {} as Record<string, unknown> }, touchLastSeen: vi.fn() }));
vi.mock("@/lib/current-member", async (original) => ({ ...(await original<object>()), getCurrentMember: async () => mocks.member.current }));
vi.mock("@/lib/presence/last-seen", () => ({ touchLastSeen: mocks.touchLastSeen }));

const { POST } = await import("./route");

const ORIGIN = "http://localhost:3000";
const post = (origin: string | null = ORIGIN, extra: Record<string, string> = {}) =>
  POST(new Request(`${ORIGIN}/api/realtime/seen`, { method: "POST", headers: origin ? { origin, ...extra } : extra }));

async function expectBare204(response: Response) {
  expect(response.status).toBe(204);
  expect(await response.text()).toBe("");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.touchLastSeen.mockResolvedValue(undefined);
  mocks.member.current = { kind: "member", user: { id: "u1" } };
});

describe("POST /api/realtime/seen", () => {
  it("touches last seen for a signed-in caller", async () => {
    await expectBare204(await post());
    expect(mocks.touchLastSeen).toHaveBeenCalledWith("u1");
  });

  it("answers the same 204 and touches nothing when signed out", async () => {
    mocks.member.current = { kind: "signed-out" };
    await expectBare204(await post());
    expect(mocks.touchLastSeen).not.toHaveBeenCalled();
  });

  it("touches nothing from a foreign or missing origin", async () => {
    await expectBare204(await post("https://evil.example"));
    await expectBare204(await post(null));
    expect(mocks.touchLastSeen).not.toHaveBeenCalled();
  });

  it("follows x-forwarded-host like server actions", async () => {
    await expectBare204(await post("https://app.example.com", { "x-forwarded-host": "app.example.com" }));
    expect(mocks.touchLastSeen).toHaveBeenCalledTimes(1);
  });

  it("still answers 204 when the write fails", async () => {
    mocks.touchLastSeen.mockRejectedValue(new Error("db down"));
    await expectBare204(await post());
  });
});
