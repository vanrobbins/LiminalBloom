// Deleting a company-wide role against the dev database (spec 0.7.1d 4.5): people and pending invitations of every
// copy move to each store's own row for the target role, pinned to the count the person saw, then the copies and the
// definition go, all in one statement.

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { invitation } from "@/db/auth-schema";
import { roleOf } from "@/lib/access/roles-test";
import { makeInvitation, makePerson } from "@/lib/access/test-roles";
import type { Switch } from "@/lib/access/switches";

import { companyLog, definitionsOf, expectCopiesMatch, makeWideCompany, storeEvents, storeRoles, teardownWide } from "./test-wide-roles";
import { addWideRole } from "./wide-roles-add";
import { deleteWideRole, readWideDeleteCounts } from "./wide-roles-delete";
import { readCompanyLadder } from "./wide-roles-read";

afterAll(teardownWide);

const VM_WORKER: Switch[] = ["view", "products.stock", "products.sale", "planograms.draft"];
const SA = { kind: "builtin", key: "sales_associate" } as const;
const educator = { name: "Educator", below: { kind: "builtin", key: "vm_worker" }, switches: VM_WORKER } as const;
const rowOf = async (storeId: string, key: string) => (await storeRoles(storeId)).find((r) => r.builtin === key)!;
const copyOf = async (storeId: string, roleId: string) => (await storeRoles(storeId)).find((r) => r.companyRoleId === roleId)!;

/** Educator in three stores: two people in the first, a person and a pending (and an old) invitation in the second, a bystander in the third. */
async function withPeople(label: string) {
  const c = await makeWideCompany(label);
  await addWideRole(c.company.id, c.owner, educator);
  const [def] = await definitionsOf(c.company.id);
  const [s0, s1, s2] = c.stores;
  const [copy0, copy1] = [(await copyOf(s0.id, def.id)).id, (await copyOf(s1.id, def.id)).id];
  const a = await makePerson(s0.id, copy0);
  const b = await makePerson(s0.id, copy0);
  const d = await makePerson(s1.id, copy1);
  const pending = await makeInvitation(s1.id, d.userId, copy1);
  const old = await makeInvitation(s1.id, d.userId, copy1);
  await db.update(invitation).set({ status: "accepted" }).where(eq(invitation.id, old));
  const bystander = await makePerson(s2.id, (await rowOf(s2.id, "vm_worker")).id);
  return { ...c, def, a, b, d, pending, old, bystander };
}

describe("readWideDeleteCounts", { timeout: 60_000 }, () => {
  it("counts people and pending invitations per store, with the store names", async () => {
    const c = await withPeople("wd-count");
    expect(await readWideDeleteCounts(c.company.id, c.def.id)).toEqual({
      stores: [
        { id: c.stores[0].id, name: c.stores[0].name, people: 2, invitations: 0 },
        { id: c.stores[1].id, name: c.stores[1].name, people: 1, invitations: 1 },
        { id: c.stores[2].id, name: c.stores[2].name, people: 0, invitations: 0 },
      ],
      people: 3,
      invitations: 1,
      total: 4,
    });
  });
});

describe("deleteWideRole", { timeout: 60_000 }, () => {
  it("moves people and invitations in every store to that store's own row, then removes every copy and the definition", async () => {
    const c = await withPeople("wd-move");
    const [s0, s1, s2] = c.stores;
    const renamed = await rowOf(s1.id, "sales_associate");
    await db.execute(sql`update role_definitions set name = 'Floor Sales' where id = ${renamed.id}`);
    // A declined invitation moves to the store's row too (not "No role"); the counts stay pending-only.
    const declined = await makeInvitation(s1.id, c.d.userId, (await copyOf(s1.id, c.def.id)).id);
    await db.update(invitation).set({ status: "rejected" }).where(eq(invitation.id, declined));
    const out = await deleteWideRole(c.company.id, c.owner, c.def.id, SA, 4);
    expect(out).toEqual({ status: "deleted", name: "Educator", people: 3, invitations: 1, stores: 3, movedTo: "Sales Associate" });
    expect((await db.select().from(invitation).where(eq(invitation.id, declined)))[0].roleId).toBe(renamed.id);
    const sa0 = (await rowOf(s0.id, "sales_associate")).id;
    expect([await roleOf(c.a.memberId), await roleOf(c.b.memberId)]).toEqual([sa0, sa0]);
    expect(await roleOf(c.d.memberId)).toBe(renamed.id);
    expect((await db.select().from(invitation).where(eq(invitation.id, c.pending)))[0].roleId).toBe(renamed.id);
    expect((await db.select().from(invitation).where(eq(invitation.id, c.old)))[0].roleId).toBeNull();
    expect(await roleOf(c.bystander.memberId)).toBe((await rowOf(s2.id, "vm_worker")).id);
    expect(await definitionsOf(c.company.id)).toEqual([]);
    for (const s of c.stores) expect((await storeRoles(s.id)).filter((r) => r.companyRoleId !== null)).toEqual([]);
    await expectCopiesMatch(c.company.id, c.stores);
    const events = await storeEvents(c.stores.map((s) => s.id));
    expect(events.filter((e) => e.event === "member_role_changed")).toHaveLength(3);
    const deleted = events.filter((e) => e.event === "wide_role_deleted");
    expect(deleted).toHaveLength(3);
    expect(deleted.find((e) => e.storeId === s1.id)?.detail).toMatchObject({ role: "Educator", people: 1, invitations: 1, movedTo: "Floor Sales" });
    expect(await companyLog(c.company.id)).toEqual(["wide_role_created", "wide_role_deleted"]);
  });

  it("moves to another company-wide role by each store's copy of it", async () => {
    const c = await withPeople("wd-wide");
    await addWideRole(c.company.id, c.owner, { name: "Trainer", below: { kind: "company", id: c.def.id }, switches: ["view", "products.stock"] });
    const trainer = (await definitionsOf(c.company.id)).find((d) => d.name === "Trainer")!;
    expect(await deleteWideRole(c.company.id, c.owner, c.def.id, { kind: "company", id: trainer.id }, 4)).toMatchObject({ status: "deleted", movedTo: "Trainer" });
    expect(await roleOf(c.d.memberId)).toBe((await copyOf(c.stores[1].id, trainer.id)).id);
    expect((await definitionsOf(c.company.id)).map((d) => d.name)).toEqual(["Trainer"]);
  });

  it("deletes a role nobody holds with no target", async () => {
    const c = await makeWideCompany("wd-empty", 2);
    await addWideRole(c.company.id, c.owner, educator);
    const [def] = await definitionsOf(c.company.id);
    expect(await deleteWideRole(c.company.id, c.owner, def.id, null, 0)).toEqual({ status: "deleted", name: "Educator", people: 0, invitations: 0, stores: 2, movedTo: null });
    expect(await definitionsOf(c.company.id)).toEqual([]);
    expect(await companyLog(c.company.id)).toEqual(["wide_role_created", "wide_role_deleted"]);
  });

  it("is stale when someone joined after the count was read, and writes nothing", async () => {
    const c = await withPeople("wd-stale");
    const counts = await readWideDeleteCounts(c.company.id, c.def.id);
    await makePerson(c.stores[2].id, (await copyOf(c.stores[2].id, c.def.id)).id);
    const before = await Promise.all(c.stores.map((s) => storeRoles(s.id)));
    expect(await deleteWideRole(c.company.id, c.owner, c.def.id, SA, counts.total)).toEqual({ status: "stale" });
    expect(await Promise.all(c.stores.map((s) => storeRoles(s.id)))).toEqual(before);
    expect(await roleOf(c.a.memberId)).toBe((await copyOf(c.stores[0].id, c.def.id)).id);
    expect(await deleteWideRole(c.company.id, c.owner, c.def.id, SA, counts.total + 1)).toMatchObject({ status: "deleted", people: 4 });
  });

  it("is stale when the page's read of the company is out of date", async () => {
    const c = await makeWideCompany("wd-seen", 1);
    await addWideRole(c.company.id, c.owner, educator);
    const [def] = await definitionsOf(c.company.id);
    const seen = await readCompanyLadder(c.company.id);
    await addWideRole(c.company.id, c.owner, { name: "Trainer", below: SA, switches: ["view"] });
    expect(await deleteWideRole(c.company.id, c.owner, def.id, null, 0, seen!)).toEqual({ status: "stale" });
    expect(await definitionsOf(c.company.id)).toHaveLength(2);
  });

  it("refuses a missing target when people hold it, a target that is the role itself or unknown, a regional manager and an unknown role", async () => {
    const c = await withPeople("wd-refuse");
    const before = await Promise.all(c.stores.map((s) => storeRoles(s.id)));
    expect(await deleteWideRole(c.company.id, c.owner, c.def.id, null, 4)).toEqual({ status: "invalid" });
    expect(await deleteWideRole(c.company.id, c.owner, c.def.id, { kind: "company", id: c.def.id }, 4)).toEqual({ status: "invalid" });
    expect(await deleteWideRole(c.company.id, c.owner, c.def.id, { kind: "company", id: "nope" }, 4)).toEqual({ status: "invalid" });
    expect(await deleteWideRole(c.company.id, c.manager, c.def.id, SA, 4)).toEqual({ status: "forbidden" });
    expect(await deleteWideRole(c.company.id, c.owner, "nope", SA, 4)).toEqual({ status: "gone" });
    expect(await Promise.all(c.stores.map((s) => storeRoles(s.id)))).toEqual(before);
  });

  it("touches no store of another company", async () => {
    const c = await withPeople("wd-iso");
    const other = await withPeople("wd-iso-other");
    const before = await storeRoles(other.stores[0].id);
    await deleteWideRole(c.company.id, c.owner, c.def.id, SA, 4);
    expect(await storeRoles(other.stores[0].id)).toEqual(before);
    expect(await roleOf(other.a.memberId)).toBe((await copyOf(other.stores[0].id, other.def.id)).id);
    expect(await definitionsOf(other.company.id)).toHaveLength(1);
  });
});
