import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ loadLayout: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/layout/load", () => ({ loadLayout: mocks.loadLayout }));

import { homeAfterTwoFactor } from "./after-two-factor";

const store = (...switches: string[]) => ({ store: { id: "s1", switches: ["view", ...switches] as never[] } });

describe("homeAfterTwoFactor", () => {
  beforeEach(() => mocks.loadLayout.mockReset());

  it("goes to Home with no read for a person without a store or without the map switch", async () => {
    expect(await homeAfterTwoFactor({ store: null })).toBe("/home");
    expect(await homeAfterTwoFactor({})).toBe("/home");
    expect(await homeAfterTwoFactor(store("people.manage"))).toBe("/home");
    expect(mocks.loadLayout).not.toHaveBeenCalled();
  });

  it("goes to /setup while the new store has no map", async () => {
    mocks.loadLayout.mockResolvedValue({ outline: null, entrances: [], zones: [], fixtures: [], faces: [], sets: [], runs: [] });
    expect(await homeAfterTwoFactor(store("layout.edit"))).toBe("/setup");
    expect(mocks.loadLayout).toHaveBeenCalledTimes(1);
  });
});
