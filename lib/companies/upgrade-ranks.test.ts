import { describe, expect, it } from "vitest";

import { builtinRole } from "@/lib/access/roles";

import { defaultStoreProblem } from "./wide-roles-default";
import { upgradeRanks, type UpgradeRole } from "./upgrade-ranks";

const built = (key: string, rank: number): UpgradeRole => ({ id: key, rank, builtin: key, companyRoleId: null });
const custom = (id: string, rank: number): UpgradeRole => ({ id, rank, builtin: null, companyRoleId: null });
const FIVE = [built("store_manager", 100), built("assistant_manager", 200), built("vm_manager", 300), built("vm_worker", 400), built("sales_associate", 500)];

describe("upgradeRanks", () => {
  it("gives nothing for a store with no custom roles", () => {
    expect(upgradeRanks(FIVE)).toEqual([]);
  });

  it("places a custom role between the built-ins it stands between, at the middle of the gap", () => {
    expect(upgradeRanks([...FIVE, custom("floor lead", 250)])).toEqual([{ id: "floor lead", rank: 250 }]);
    expect(upgradeRanks([...FIVE, custom("greeter", 550)])).toEqual([{ id: "greeter", rank: 550 }]);
  });

  it("follows the store's order, not its raw rank numbers, when the store was renumbered", () => {
    const renumbered = [built("store_manager", 100), custom("lead", 150), built("assistant_manager", 300), built("vm_manager", 400), built("vm_worker", 500), built("sales_associate", 600)];
    expect(upgradeRanks(renumbered)).toEqual([{ id: "lead", rank: 150 }]);
  });

  it("spreads several customs in one gap evenly, in order, with no clash", () => {
    const ranks = upgradeRanks([...FIVE, custom("c", 230), custom("a", 210), custom("b", 220)]) ?? [];
    expect(ranks).toEqual([{ id: "a", rank: 225 }, { id: "b", rank: 250 }, { id: "c", rank: 275 }]);
  });

  it("holds more than 20 customs in one gap without a clash", () => {
    const many = Array.from({ length: 20 }, (_, i) => custom(`r${i}`, 201 + i));
    const ranks = upgradeRanks([...FIVE, ...many]) ?? [];
    expect(new Set(ranks.map((r) => r.rank)).size).toBe(20);
    expect(ranks.every((r) => r.rank > 200 && r.rank < 300)).toBe(true);
  });

  it("leaves out a company copy, and refuses a custom role above every built-in", () => {
    expect(upgradeRanks([...FIVE, { id: "copy", rank: 250, builtin: null, companyRoleId: "w1" }])).toEqual([]);
    expect(upgradeRanks([custom("odd", 50), ...FIVE])).toBeNull();
  });

  it("keeps the default store nesting when the customs nest in the store", () => {
    const ranks = upgradeRanks([...FIVE, custom("lead", 250)]) ?? [];
    const defs = ranks.map((r) => ({ id: r.id, name: r.id, rank: r.rank, switches: builtinRole("vm_manager").switches }));
    expect(defaultStoreProblem(defs)).toBeNull();
  });
});
