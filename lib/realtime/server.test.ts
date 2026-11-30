import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const allow = vi.fn();
  const authorize = vi.fn(async () => ({ status: 200, body: "{\"token\":\"t\"}" }));
  return { allow, authorize, prepareSession: vi.fn(() => ({ allow, authorize })), ctor: vi.fn() };
});

vi.mock("@liveblocks/node", () => ({
  Liveblocks: class {
    constructor(opts: unknown) {
      h.ctor(opts);
    }
    prepareSession = h.prepareSession;
  },
}));

import { issueToken } from "./server";

const person = { userId: "u1", name: "Ada Lovelace", initials: "AL" };

describe("issueToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("LIVEBLOCKS_SECRET_KEY", "sk_dev_test");
  });

  it("allows exactly one room with write access", async () => {
    const res = await issueToken(person, "store:x", "write");
    expect(h.allow).toHaveBeenCalledTimes(1);
    expect(h.allow).toHaveBeenCalledWith("store:x", ["*:write"]);
    expect(h.prepareSession).toHaveBeenCalledWith("u1", { userInfo: { name: "Ada Lovelace", initials: "AL" } });
    expect(h.ctor).toHaveBeenCalledWith({ secret: "sk_dev_test" });
    expect(res).toEqual({ status: 200, body: "{\"token\":\"t\"}" });
  });

  it("allows read access only for a read token", async () => {
    await issueToken(person, "store:x", "read");
    expect(h.allow).toHaveBeenCalledTimes(1);
    expect(h.allow).toHaveBeenCalledWith("store:x", ["*:read"]);
  });
});
