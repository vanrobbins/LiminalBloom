// Changing what a company-wide role can do against the dev database (spec 0.7.1d 4.3): a staged batch, nesting checked
// in every store (a store whose own roles would break it refuses the whole save, by name), the definition and every
// copy written together, locked switches put back, two-factor following the store editor's rule.

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { roleDefinitions } from "@/db/schema";
import type { Switch } from "@/lib/access/switches";

import { companyLog, definitionsOf, expectCopiesMatch, makeWideCompany, storeEvents, storeRoles, teardownWide } from "./test-wide-roles";
import { addWideRole } from "./wide-roles-add";
import { saveWideSwitches } from "./wide-roles-permissions";
import { readCompanyLadder } from "./wide-roles-read";

afterAll(teardownWide);

const VM_WORKER: Switch[] = ["view", "products.stock", "products.sale", "planograms.draft"];
const educator = { name: "Educator", below: { kind: "builtin", key: "vm_worker" }, switches: VM_WORKER } as const;

async function withEducator(label: string, stores = 3) {
  const c = await makeWideCompany(label, stores);
  await addWideRole(c.company.id, c.owner, educator);
  return { ...c, def: (await definitionsOf(c.company.id))[0] };
}

describe("saveWideSwitches", { timeout: 60_000 }, () => {
  it("changes the definition and every copy, bumps versions and logs what was turned off per store", async () => {
    const c = await withEducator("wp-ok");
    const out = await saveWideSwitches(c.company.id, c.owner, [{ roleId: c.def.id, version: c.def.version, switches: ["view", "products.stock", "planograms.draft"] }]);
    expect(out).toEqual({ status: "saved", roles: 1, stores: 3 });
    const [def] = await definitionsOf(c.company.id);
    expect(def).toMatchObject({ switches: ["view", "products.stock", "planograms.draft"], version: 2 });
    for (const s of c.stores) expect((await storeRoles(s.id)).find((r) => r.companyRoleId === def.id)).toMatchObject({ version: 2 });
    await expectCopiesMatch(c.company.id, c.stores);
    expect(await companyLog(c.company.id)).toEqual(["wide_role_created", "wide_role_switches_changed"]);
    const events = (await storeEvents(c.stores.map((s) => s.id))).filter((e) => e.event === "wide_role_switches_changed");
    expect(events).toHaveLength(3);
    expect(events[0].detail).toMatchObject({ role: "Educator", added: [], removed: ["products.sale"] });
  });

  it("puts view back and turns two-factor on when the role gains a people or roles permission, never off", async () => {
    const c = await makeWideCompany("wp-2fa", 2);
    await addWideRole(c.company.id, c.owner, { name: "Coach", below: { kind: "builtin", key: "vm_manager" }, switches: VM_WORKER });
    const [coach] = await definitionsOf(c.company.id);
    expect(coach.requiresTwoFactor).toBe(false);
    expect(await saveWideSwitches(c.company.id, c.owner, [{ roleId: coach.id, version: 1, switches: [...VM_WORKER.slice(1), "people.manage"] }])).toMatchObject({ status: "saved" });
    expect((await definitionsOf(c.company.id))[0]).toMatchObject({ switches: [...VM_WORKER, "people.manage"], requiresTwoFactor: true });
    await expectCopiesMatch(c.company.id, c.stores);
    expect(await saveWideSwitches(c.company.id, c.owner, [{ roleId: coach.id, version: 2, switches: VM_WORKER }])).toMatchObject({ status: "saved" });
    expect((await definitionsOf(c.company.id))[0].requiresTwoFactor).toBe(true);
    await expectCopiesMatch(c.company.id, c.stores);
  });

  it("refuses the whole save when one store would break nesting, naming it, and writes nothing", async () => {
    const c = await withEducator("wp-nest");
    // In the second store Sales Associate (below Educator) also runs sales, so Educator cannot stop running them.
    await db.update(roleDefinitions).set({ switches: ["view", "products.stock", "products.sale"] }).where(sql`${roleDefinitions.storeId} = ${c.stores[1].id} and ${roleDefinitions.builtin} = 'sales_associate'`);
    const out = await saveWideSwitches(c.company.id, c.owner, [{ roleId: c.def.id, version: 1, switches: ["view", "products.stock", "planograms.draft"] }]);
    expect(out).toMatchObject({ status: "nesting", store: c.stores[1].name, problem: { switch: "products.sale", direction: "off" } });
    expect((await definitionsOf(c.company.id))[0]).toMatchObject({ switches: VM_WORKER, version: 1 });
    await expectCopiesMatch(c.company.id, c.stores);
    // Turning something on is refused too when a higher role in some store lacks it.
    const on = await saveWideSwitches(c.company.id, c.owner, [{ roleId: c.def.id, version: 1, switches: [...VM_WORKER, "layout.edit"] }]);
    expect(on).toMatchObject({ status: "nesting", problem: { switch: "layout.edit", direction: "on" } });
  });

  it("saves a batch of two roles together, or neither when one version is old", async () => {
    const c = await withEducator("wp-batch", 2);
    await addWideRole(c.company.id, c.owner, { name: "Coach", below: { kind: "company", id: c.def.id }, switches: ["view", "products.stock"] });
    const [first, second] = await definitionsOf(c.company.id);
    const edits = [
      { roleId: first.id, version: first.version, switches: ["view", "products.stock", "planograms.draft"] as Switch[] },
      { roleId: second.id, version: 5, switches: ["view"] as Switch[] },
    ];
    expect(await saveWideSwitches(c.company.id, c.owner, edits)).toEqual({ status: "stale" });
    expect((await definitionsOf(c.company.id)).map((d) => d.version)).toEqual([1, 1]);
    edits[1].version = 1;
    edits[1].switches = ["view", "products.stock"];
    expect(await saveWideSwitches(c.company.id, c.owner, edits)).toEqual({ status: "saved", roles: 1, stores: 2 });
    await expectCopiesMatch(c.company.id, c.stores);
  });

  it("refuses a regional manager, an empty or unchanged save, an unknown role, and a stale read", async () => {
    const c = await withEducator("wp-refuse", 1);
    const same = [{ roleId: c.def.id, version: 1, switches: VM_WORKER }];
    expect(await saveWideSwitches(c.company.id, c.manager, same)).toEqual({ status: "forbidden" });
    expect(await saveWideSwitches(c.company.id, c.owner, [])).toEqual({ status: "invalid" });
    expect(await saveWideSwitches(c.company.id, c.owner, same)).toEqual({ status: "invalid" });
    expect(await saveWideSwitches(c.company.id, c.owner, [{ ...same[0], roleId: "nope" }])).toEqual({ status: "gone" });
    const seen = await readCompanyLadder(c.company.id);
    await db.execute(sql`update companies set updated_at = clock_timestamp() where id = ${c.company.id}`);
    expect(await saveWideSwitches(c.company.id, c.owner, [{ ...same[0], switches: ["view", "products.stock", "planograms.draft"] }], seen!)).toEqual({ status: "stale" });
    expect((await definitionsOf(c.company.id))[0].switches).toEqual(VM_WORKER);
  });

  it("leaves another company's copy of a role with the same name alone", async () => {
    const c = await withEducator("wp-iso", 1);
    const other = await withEducator("wp-iso-other", 1);
    const before = await storeRoles(other.stores[0].id);
    expect(await saveWideSwitches(c.company.id, c.owner, [{ roleId: c.def.id, version: 1, switches: ["view", "products.stock"] }])).toMatchObject({ status: "saved" });
    expect(await storeRoles(other.stores[0].id)).toEqual(before);
    expect((await db.select().from(roleDefinitions).where(eq(roleDefinitions.storeId, other.stores[0].id))).find((r) => r.name === "Educator")!.switches).toEqual(VM_WORKER);
  });
});
