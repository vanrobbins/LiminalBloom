import { describe, expect, it } from "vitest";

import { BUILTIN_ROLES } from "@/lib/access/roles";

import { placeCopyBelow, replaceCopy, type StoreCopyRow } from "./wide-roles-place";

const builtins = (): StoreCopyRow[] => BUILTIN_ROLES.map((r) => ({ id: r.key, rank: r.rank, builtin: r.key, companyRoleId: null }));
const own = (id: string, rank: number): StoreCopyRow => ({ id, rank, builtin: null, companyRoleId: null });
const copy = (companyRoleId: string, rank: number): StoreCopyRow => ({ id: `copy-${companyRoleId}`, rank, builtin: null, companyRoleId });
const store = (...extra: StoreCopyRow[]) => ({ roles: [...builtins(), ...extra].sort((a, b) => a.rank - b.rank) });
const rankMap = (ranks: { id: string; rank: number }[]) => Object.fromEntries(ranks.map((r) => [r.id, r.rank]));
const VMW = { kind: "builtin", key: "vm_worker" } as const;
const SA = { kind: "builtin", key: "sales_associate" } as const;

describe("placeCopyBelow", () => {
  it("puts a copy in the middle of the gap below a built-in found by its key, changing no rank", () => {
    const out = placeCopyBelow(store(), VMW);
    expect(out).toMatchObject({ status: "placed", rank: 450 });
    if (out.status === "placed") expect(rankMap(out.ranks)).toEqual({ store_manager: 100, assistant_manager: 200, vm_manager: 300, vm_worker: 400, sales_associate: 500 });
  });

  it("goes a full step below the last role when the anchor is the last one", () => {
    expect(placeCopyBelow(store(), SA)).toMatchObject({ status: "placed", rank: 600 });
  });

  it("goes directly below the anchor, above a store's own role sitting in the anchor's gap", () => {
    const out = placeCopyBelow(store(own("mine", 410)), VMW);
    expect(out).toMatchObject({ status: "placed", rank: 405 });
    if (out.status === "placed") expect(rankMap(out.ranks).mine).toBe(410);
  });

  it("finds a built-in by key even when the store renamed or renumbered it", () => {
    const roles = store().roles.map((r) => (r.builtin === "vm_worker" ? { ...r, rank: 420 } : r));
    expect(placeCopyBelow({ roles }, VMW)).toMatchObject({ status: "placed", rank: 460 });
  });

  it("renumbers the store, as adding a role does, when there is no whole number in the gap", () => {
    const out = placeCopyBelow(store(own("mine", 401)), VMW);
    expect(out).toMatchObject({ status: "placed", rank: 500 });
    if (out.status === "placed") {
      expect(rankMap(out.ranks)).toEqual({ store_manager: 100, assistant_manager: 200, vm_manager: 300, vm_worker: 400, mine: 600, sales_associate: 700 });
      expect(out.ranks.map((r) => r.id)).not.toContain("(new)");
    }
  });

  it("finds a company-wide anchor by its company role id, not by name or position", () => {
    const s = store(copy("c1", 450), own("mine", 480));
    const out = placeCopyBelow(s, { kind: "company", id: "c1" });
    expect(out).toMatchObject({ status: "placed", rank: 465 });
  });

  it("renumbers when the gap below a company-wide anchor is full", () => {
    const out = placeCopyBelow(store(copy("c1", 450), own("mine", 451)), { kind: "company", id: "c1" });
    expect(out).toMatchObject({ status: "placed", rank: 600 });
    if (out.status === "placed") expect(rankMap(out.ranks)).toMatchObject({ vm_worker: 400, "copy-c1": 500, mine: 700, sales_associate: 800 });
  });

  it("says the anchor is missing when the store has no such row", () => {
    expect(placeCopyBelow(store(), { kind: "company", id: "c1" })).toEqual({ status: "anchor-missing" });
    expect(placeCopyBelow({ roles: store().roles.filter((r) => r.builtin !== "vm_worker") }, VMW)).toEqual({ status: "anchor-missing" });
  });

  it("does not take a store's own role for a company one, whatever its id", () => {
    expect(placeCopyBelow(store(own("c1", 450)), { kind: "company", id: "c1" })).toEqual({ status: "anchor-missing" });
  });
});

describe("replaceCopy", () => {
  it("moving up puts the copy directly above the neighbour, and a store role between keeps its rank", () => {
    const s = store(copy("c1", 450), own("mine", 460), copy("c2", 470));
    const out = replaceCopy(s, "c2", { kind: "company", id: "c1" }, "up");
    expect(out).toMatchObject({ status: "placed", rank: 425 });
    if (out.status === "placed") {
      expect(rankMap(out.ranks)).toMatchObject({ "copy-c1": 450, mine: 460 });
      expect(out.ranks.map((r) => r.id)).not.toContain("copy-c2");
    }
  });

  it("moving down puts the copy directly below the neighbour, and a store role between keeps its rank", () => {
    const s = store(copy("c1", 450), own("mine", 460), copy("c2", 470));
    const out = replaceCopy(s, "c1", { kind: "company", id: "c2" }, "down");
    expect(out).toMatchObject({ status: "placed", rank: 485 });
    if (out.status === "placed") expect(rankMap(out.ranks)).toMatchObject({ "copy-c2": 470, mine: 460 });
  });

  it("moves past a built-in neighbour, found by key", () => {
    const s = store(copy("c1", 450));
    expect(replaceCopy(s, "c1", VMW, "up")).toMatchObject({ status: "placed", rank: 350 });
    expect(replaceCopy(s, "c1", SA, "down")).toMatchObject({ status: "placed", rank: 600 });
  });

  it("renumbers the store when the place above the neighbour is full", () => {
    const s = store(own("mine", 399), copy("c1", 450));
    const out = replaceCopy(s, "c1", VMW, "up");
    expect(out).toMatchObject({ status: "placed", rank: 500 });
    if (out.status === "placed") expect(rankMap(out.ranks)).toEqual({ store_manager: 100, assistant_manager: 200, vm_manager: 300, mine: 400, vm_worker: 600, sales_associate: 700 });
  });

  it("never places a copy above the first role of the store", () => {
    expect(replaceCopy(store(copy("c1", 150)), "c1", { kind: "builtin", key: "store_manager" }, "up")).toEqual({ status: "top" });
  });

  it("says what is missing: the neighbour's row, or the copy itself", () => {
    expect(replaceCopy(store(copy("c1", 450)), "c1", { kind: "company", id: "gone" }, "up")).toEqual({ status: "anchor-missing" });
    expect(replaceCopy(store(), "c1", VMW, "up")).toEqual({ status: "copy-missing" });
  });
});
