// A copy of a company-wide role in a store (0.7.1d, spec 2.3): every store-side write refuses it with
// "company", read from the database, and the SQL pins the target as a non-copy so a role made a copy
// between the read and the write is "stale". A store's own role still moves past a copy.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { companyWideRoles, roleDefinitions } from "@/db/schema";
import { dropCompanies, makeCompany } from "@/lib/companies/test-companies";
import { dropStores } from "@/lib/products/test-stores";

import { deleteRole } from "./roles-delete";
import { applyRename, createRole, moveRole, renameRole, swapRanks } from "./roles-structure";
import { applyChanges, resetRole, saveSwitches, type Planned } from "./roles-switches";
import { setRequiresTwoFactor } from "./roles-two-factor";
import { addCustom, byBuiltin, eventsOf, highRankIn, rolesOf, withOnly } from "./roles-test";
import { readSnapshot } from "./roles-write";
import { dropPeople, makeStoreWithRoles } from "./test-roles";
import type { Switch } from "./switches";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const STOCK: Switch[] = ["view", "products.stock", "products.sale", "planograms.draft"];

/** A store with a company-wide definition "Educator" and its copy at rank 350. */
async function withCopy(label: string) {
  const s = await makeStoreWithRoles(label);
  const company = await makeCompany(label);
  const [def] = await db.insert(companyWideRoles).values({ companyId: company.id, name: "Educator", rank: 350, switches: STOCK }).returning();
  const [copy] = await db.insert(roleDefinitions).values({ storeId: s.store, name: "Educator", rank: 350, switches: STOCK, companyRoleId: def.id }).returning();
  const actor = withOnly(await highRankIn(s), "roles.manage", "products.stock", "products.sale", "planograms.draft");
  return { s, copy, actor, companyName: `Test company ${label}` };
}

describe("store-side writes refuse a copy", () => {
  it("rename, switches, reset, two-factor, move and delete all say company and change nothing", async () => {
    const { s, copy, actor, companyName } = await withCopy("cc-refuse");
    const before = await rolesOf(s.store);
    const refused = { status: "company", company: companyName };
    const vmm = await byBuiltin(s.store, "vm_manager");
    expect(await renameRole(s.store, actor, copy.id, copy.version, "Teacher")).toEqual(refused);
    expect(await saveSwitches(s.store, actor, [{ roleId: copy.id, version: copy.version, switches: ["view"] }])).toEqual(refused);
    expect(await resetRole(s.store, actor, copy.id, copy.version)).toEqual(refused);
    expect(await setRequiresTwoFactor(s.store, actor, copy.id, copy.version, true)).toEqual(refused);
    expect(await moveRole(s.store, actor, copy.id, "up", vmm.id)).toEqual(refused);
    expect(await deleteRole(s.store, actor, { roleId: copy.id, version: copy.version, moveToId: null, members: 0, invitations: 0 })).toEqual(refused);
    expect(await rolesOf(s.store)).toEqual(before);
    expect(await eventsOf(s.store)).toEqual([]);
  });

  it("refuses the copy before the rank rule: an actor who could not act on it is still told company", async () => {
    const { s, copy, companyName } = await withCopy("cc-first");
    const actor = { ...withOnly(await highRankIn(s), "roles.manage"), rank: 900 };
    expect(await renameRole(s.store, actor, copy.id, 999, "Teacher")).toEqual({ status: "company", company: companyName });
  });

  it("lets a store's own role move past a copy", async () => {
    const { s, copy, actor } = await withCopy("cc-past");
    const own = await addCustom(s.store, "Floor lead", 360, STOCK);
    expect(await moveRole(s.store, actor, own.id, "up", copy.id)).toMatchObject({ status: "moved", past: "Educator" });
    const rows = await rolesOf(s.store);
    expect(rows.find((r) => r.id === own.id)!.rank).toBe(350);
    expect(rows.find((r) => r.id === copy.id)!.rank).toBe(360);
  });

  it("lets a store add a role next to a copy (the copy may be renumbered)", async () => {
    const { s, copy, actor } = await withCopy("cc-add");
    expect(await createRole(s.store, actor, { name: "Greeter", belowId: copy.id, switches: STOCK })).toEqual({ status: "created", name: "Greeter" });
  });
});

describe("the SQL pins the target as a non-copy", () => {
  const becomeCopy = async (id: string) => {
    const company = await makeCompany(`pin-${id.slice(0, 6)}`);
    const [def] = await db.insert(companyWideRoles).values({ companyId: company.id, name: "Made", rank: 360, switches: STOCK }).returning();
    await db.update(roleDefinitions).set({ companyRoleId: def.id }).where(eq(roleDefinitions.id, id));
  };

  it("rename: a role made a copy after it was read is stale", async () => {
    const s = await makeStoreWithRoles("cc-pin-rename");
    const own = await addCustom(s.store, "Floor lead", 360, STOCK);
    const role = (await readSnapshot(s.store)).roles.find((r) => r.id === own.id)!;
    await becomeCopy(own.id);
    expect(await applyRename(s.store, withOnly(await highRankIn(s), "roles.manage"), role, "Other")).toEqual({ status: "stale" });
    expect((await rolesOf(s.store)).find((r) => r.id === own.id)!.name).toBe("Floor lead");
  });

  it("switches: a role made a copy after it was read changes nothing", async () => {
    const s = await makeStoreWithRoles("cc-pin-sw");
    const own = await addCustom(s.store, "Floor lead", 360, STOCK);
    const snapshot = await readSnapshot(s.store);
    const role = snapshot.roles.find((r) => r.id === own.id)!;
    await becomeCopy(own.id);
    const planned: Planned[] = [{ role, next: ["view"], name: role.name }];
    const out = await applyChanges(s.store, withOnly(await highRankIn(s), "roles.manage", "products.stock"), snapshot, planned, "role_switches_changed");
    expect("rows" in out && out.rows).toEqual([]);
    expect((await rolesOf(s.store)).find((r) => r.id === own.id)!.switches).toEqual(STOCK);
  });

  it("move: a moved role made a copy after it was read is stale", async () => {
    const s = await makeStoreWithRoles("cc-pin-move");
    const own = await addCustom(s.store, "Floor lead", 450, STOCK);
    const snapshot = await readSnapshot(s.store);
    const role = snapshot.roles.find((r) => r.id === own.id)!;
    const vmw = snapshot.roles.find((r) => r.builtin === "vm_worker")!;
    await becomeCopy(own.id);
    expect(await swapRanks(s.store, withOnly(await highRankIn(s), "roles.manage"), snapshot, role, vmw, "up")).toEqual({ status: "stale" });
    expect((await rolesOf(s.store)).find((r) => r.id === own.id)!.rank).toBe(450);
  });
});
