// Renaming a company-wide role and turning its two-factor rule on or off against the dev database (spec 0.7.1d 4.3):
// one statement updates the definition and every copy, pinned to the definition's version, and logs per store.

import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { makePerson } from "@/lib/access/test-roles";
import { addCustom } from "@/lib/access/roles-test";
import type { Switch } from "@/lib/access/switches";

import { companyLog, definitionsOf, expectCopiesMatch, makeWideCompany, storeEvents, storeRoles, teardownWide } from "./test-wide-roles";
import { addWideRole } from "./wide-roles-add";
import { renameWideRole, setWideTwoFactor } from "./wide-roles-edit";
import { readCompanyLadder } from "./wide-roles-read";

afterAll(teardownWide);

const VM_WORKER: Switch[] = ["view", "products.stock", "products.sale", "planograms.draft"];
const educator = { name: "Educator", below: { kind: "builtin", key: "vm_worker" }, switches: VM_WORKER } as const;

async function withEducator(label: string, stores = 3) {
  const c = await makeWideCompany(label, stores);
  await addWideRole(c.company.id, c.owner, educator);
  return { ...c, def: (await definitionsOf(c.company.id))[0] };
}

describe("renameWideRole", { timeout: 60_000 }, () => {
  it("refuses a built-in default name in any case, with no store named", async () => {
    const c = await withEducator("we-builtin", 0);
    expect(await renameWideRole(c.company.id, c.owner, c.def.id, c.def.version, "Store MANAGER")).toEqual({ status: "taken", store: null });
    expect((await definitionsOf(c.company.id))[0]).toMatchObject({ name: "Educator", version: 1 });
  });

  it("renames the definition and every copy, bumps their versions and logs per store", async () => {
    const c = await withEducator("we-rename");
    expect(await renameWideRole(c.company.id, c.owner, c.def.id, c.def.version, "  Trainer ")).toEqual({ status: "renamed", from: "Educator", to: "Trainer", stores: 3 });
    const [def] = await definitionsOf(c.company.id);
    expect(def).toMatchObject({ name: "Trainer", version: c.def.version + 1 });
    for (const s of c.stores) {
      const copy = (await storeRoles(s.id)).find((r) => r.companyRoleId === def.id)!;
      expect(copy).toMatchObject({ name: "Trainer", version: 2 });
    }
    await expectCopiesMatch(c.company.id, c.stores);
    expect(await companyLog(c.company.id)).toEqual(["wide_role_created", "wide_role_renamed"]);
    const renamed = (await storeEvents(c.stores.map((s) => s.id))).filter((e) => e.event === "wide_role_renamed");
    expect(renamed).toHaveLength(3);
    expect(renamed[0].detail).toMatchObject({ from: "Educator", to: "Trainer", company: "Test company we-rename" });
  });

  it("leaves another company's roles alone, including a company-wide role of the same name", async () => {
    const c = await withEducator("we-iso", 2);
    const other = await withEducator("we-iso-other", 1);
    const before = await storeRoles(other.stores[0].id);
    expect(await renameWideRole(c.company.id, c.owner, c.def.id, c.def.version, "Trainer")).toMatchObject({ status: "renamed" });
    expect(await storeRoles(other.stores[0].id)).toEqual(before);
    expect((await definitionsOf(other.company.id))[0]).toMatchObject({ name: "Educator", version: 1 });
  });

  it("refuses a name a store or the company already has, naming the store, and changes nothing", async () => {
    const c = await withEducator("we-taken");
    await addCustom(c.stores[2].id, "trainer", 600, ["view"]);
    expect(await renameWideRole(c.company.id, c.owner, c.def.id, c.def.version, "Trainer")).toEqual({ status: "taken", store: c.stores[2].name });
    await addWideRole(c.company.id, c.owner, { name: "Coach", below: { kind: "company", id: c.def.id }, switches: ["view", "products.stock"] });
    expect(await renameWideRole(c.company.id, c.owner, c.def.id, c.def.version, "coach")).toEqual({ status: "taken", store: null });
    expect((await definitionsOf(c.company.id))[0]).toMatchObject({ name: "Educator", version: 1 });
    await expectCopiesMatch(c.company.id, c.stores);
  });

  it("refuses a regional manager, a bad name, an unchanged name, an unknown role and an old version", async () => {
    const c = await withEducator("we-refuse", 1);
    expect(await renameWideRole(c.company.id, c.manager, c.def.id, 1, "Trainer")).toEqual({ status: "forbidden" });
    expect(await renameWideRole(c.company.id, c.owner, c.def.id, 1, " ")).toEqual({ status: "empty-name" });
    expect(await renameWideRole(c.company.id, c.owner, c.def.id, 1, "x".repeat(41))).toEqual({ status: "long-name" });
    expect(await renameWideRole(c.company.id, c.owner, c.def.id, 1, "Educator")).toEqual({ status: "invalid" });
    expect(await renameWideRole(c.company.id, c.owner, "nope", 1, "Trainer")).toEqual({ status: "gone" });
    expect(await renameWideRole(c.company.id, c.owner, c.def.id, 7, "Trainer")).toEqual({ status: "stale" });
    expect((await definitionsOf(c.company.id))[0].name).toBe("Educator");
  });

  it("is stale when a store joined after the page was read", async () => {
    const c = await withEducator("we-stale", 1);
    const seen = await readCompanyLadder(c.company.id);
    await db.execute(sql`update companies set updated_at = clock_timestamp() where id = ${c.company.id}`);
    expect(await renameWideRole(c.company.id, c.owner, c.def.id, c.def.version, "Trainer", seen!)).toEqual({ status: "stale" });
    expect((await definitionsOf(c.company.id))[0].name).toBe("Educator");
  });
});

describe("setWideTwoFactor", { timeout: 60_000 }, () => {
  it("turns the rule on and off in every copy, counting the people it reaches across stores", async () => {
    const c = await withEducator("we-2fa");
    for (const s of [c.stores[0], c.stores[1]]) await makePerson(s.id, (await storeRoles(s.id)).find((r) => r.companyRoleId === c.def.id)!.id);
    expect(await setWideTwoFactor(c.company.id, c.owner, c.def.id, c.def.version, true)).toEqual({ status: "set", name: "Educator", on: true, stores: 3, people: 2 });
    expect((await definitionsOf(c.company.id))[0]).toMatchObject({ requiresTwoFactor: true, version: c.def.version + 1 });
    await expectCopiesMatch(c.company.id, c.stores);
    const [next] = await definitionsOf(c.company.id);
    expect(await setWideTwoFactor(c.company.id, c.owner, next.id, next.version, true)).toEqual({ status: "invalid" });
    expect(await setWideTwoFactor(c.company.id, c.owner, next.id, next.version, false)).toMatchObject({ status: "set", on: false });
    await expectCopiesMatch(c.company.id, c.stores);
    expect((await storeEvents(c.stores.map((s) => s.id))).filter((e) => e.event === "wide_role_two_factor_changed")).toHaveLength(6);
  });

  it("refuses a regional manager, an unknown role and an old version", async () => {
    const c = await withEducator("we-2fa-refuse", 1);
    expect(await setWideTwoFactor(c.company.id, c.manager, c.def.id, 1, true)).toEqual({ status: "forbidden" });
    expect(await setWideTwoFactor(c.company.id, c.owner, "nope", 1, true)).toEqual({ status: "gone" });
    expect(await setWideTwoFactor(c.company.id, c.owner, c.def.id, 9, true)).toEqual({ status: "stale" });
    expect((await definitionsOf(c.company.id))[0].requiresTwoFactor).toBe(false);
  });
});
