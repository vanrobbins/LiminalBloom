// Deleting a store (0.8.10 spec §4.2, §8) against the dev database: a populated standalone and company store go in one call with
// no row left under their id, a company catalog survives, a wrong company pin deletes and records nothing, and a pending upgrade
// request is withdrawn. store_deletions rows cannot be removed, so each test marks its own record clean.

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { catalogs, companyEvents, planogramAdjustmentChanges, planogramShareLinks, companyRequests, keyEvents, platformEvents, products, stockMovements, stockReports, storeDeletions } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dropCompanies, makeBareAccount, makeCompany, makeCompanyStore } from "@/lib/companies/test-companies";
import { addAdjustment, change, storeWithPlanogram } from "@/lib/planograms/test-adjustments";
import { addFixture } from "@/lib/planograms/test-planograms";
import { dropStores, seedStoreFixtures } from "@/lib/products/test-stores";
import { seedLink } from "@/lib/share/test-share";

import { deleteStore } from "./delete";

afterAll(async () => {
  // A deletion record is permanent; marking it clean keeps the dev sweep from picking test rows up.
  await db.update(storeDeletions).set({ cleanupDoneAt: new Date() }).where(sql`${storeDeletions.cleanupDoneAt} is null and ${storeDeletions.storeName} like 'Test store %'`);
  await db.delete(companyRequests).where(sql`${companyRequests.companyName} like 'T-del %'`);
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

let actor = { userId: "", name: "Sam Manager" };
beforeAll(async () => {
  actor = { userId: await makeBareAccount("del-actor"), name: "Sam Manager" };
});

/** Every table with a store_id or organization_id column, and how many rows it holds for this store (store_deletions is the record, not store data). */
async function leftovers(storeId: string): Promise<Record<string, number>> {
  const { rows: tables } = await db.execute<{ t: string; c: string }>(sql`select table_name as t, column_name as c from information_schema.columns where table_schema = 'public' and column_name in ('store_id', 'organization_id') and table_name <> 'store_deletions' and table_name not in (select table_name from information_schema.views where table_schema = 'public')`);
  const out: Record<string, number> = {};
  for (const { t, c } of tables) {
    const { rows } = await db.execute<{ n: number }>(sql`select count(*)::int as n from ${sql.identifier(t)} where ${sql.identifier(c)} = ${storeId}`);
    if (rows[0].n > 0) out[t] = rows[0].n;
  }
  return out;
}

/** A store with a planogram, adjustment, placement-bearing product, stock history, key event, share link and a person. */
async function populated(label: string) {
  const s = await storeWithPlanogram(label);
  const adj = await addAdjustment(s);
  await db.insert(planogramAdjustmentChanges).values(change(s, adj));
  const [report] = await db.insert(stockReports).values({ storeId: s.store, weekStart: "2026-11-23", fileName: "log.csv", submittedByName: "Jo" }).returning({ id: stockReports.id });
  await db.insert(stockMovements).values({ storeId: s.store, productId: s.f.productId, kind: "report", delta: 3, quantityAfter: 3, reportId: report.id, actorName: "Jo" });
  await db.insert(keyEvents).values({ storeId: s.store, event: "created", keyVersion: 1 });
  await seedLink(s.store, s.planogramId);
  await makePerson(s.store, null);
  return s;
}

describe("deleteStore", () => {
  it("deletes a populated standalone store, its catalog, and records it", async () => {
    const s = await populated("del-solo");
    expect(Object.keys(await leftovers(s.store)).length).toBeGreaterThan(8);
    const shareRows = (await db.select({ id: planogramShareLinks.id }).from(planogramShareLinks).where(eq(planogramShareLinks.storeId, s.store))).length;
    const out = await deleteStore(s.store, actor, "store", { companyId: null });
    expect(out).toMatchObject({ status: "deleted", name: expect.stringContaining("Test store") });
    expect(await leftovers(s.store)).toEqual({});
    // Its share links went with it (the public /s/<token> reads this table by hash, so a missing row is a 404).
    expect(shareRows).toBe(1);
    expect(await db.select({ id: planogramShareLinks.id }).from(planogramShareLinks).where(eq(planogramShareLinks.storeId, s.store))).toEqual([]);
    expect(await db.select({ id: catalogs.id }).from(catalogs).where(eq(catalogs.storeId, s.store))).toEqual([]);
    expect(await db.select({ id: products.id }).from(products).where(eq(products.id, s.f.productId))).toEqual([]);
    const [row] = await db.select().from(storeDeletions).where(eq(storeDeletions.storeId, s.store));
    expect(row).toMatchObject({ via: "store", companyId: null, reason: null, deletedByName: "Sam Manager", counts: { products: 2, planograms: 1, fixtures: 1, people: 1 } });
    expect(row.catalogId).not.toBeNull();
    expect(row.rooms).toEqual([`store:${s.store}`, `planogram:${s.store}:${s.f.fixtureId}`]);
    expect(await deleteStore(s.store, actor, "store", { companyId: null })).toEqual({ status: "gone" });
  });

  it("deletes a company store, keeps the company catalog and the other stores, and logs for the company", async () => {
    const owner = await makeBareAccount("del-owner");
    const company = await makeCompany("del-co", owner);
    const a = await makeCompanyStore(company.id, null, "del-a");
    const b = await makeCompanyStore(company.id, null, "del-b");
    const fa = await seedStoreFixtures(a.store);
    await addFixture(b.store);
    const out = await deleteStore(a.store, { userId: owner, name: "Ana Owner" }, "company", { companyId: company.id });
    expect(out.status).toBe("deleted");
    expect(await leftovers(a.store)).toEqual({});
    expect(await db.select({ id: products.id }).from(products).where(eq(products.id, fa.productId))).toHaveLength(1);
    expect(Object.keys(await leftovers(b.store)).length).toBeGreaterThan(2);
    const [row] = await db.select().from(storeDeletions).where(eq(storeDeletions.storeId, a.store));
    expect(row).toMatchObject({ via: "company", companyId: company.id, catalogId: null });
    const events = await db.select({ event: companyEvents.event, detail: companyEvents.detail, actorId: companyEvents.actorId }).from(companyEvents).where(eq(companyEvents.companyId, company.id));
    expect(events).toEqual([{ event: "store_deleted", detail: { store: expect.stringContaining("Test store") }, actorId: owner }]);
  });

  it("an admin delete takes the reason, logs a platform event, and names Liminal Bloom to the company", async () => {
    const owner = await makeBareAccount("adm-owner");
    const company = await makeCompany("adm-co", owner);
    const a = await makeCompanyStore(company.id, null, "adm-a");
    const admin = await makeBareAccount("adm-admin");
    await expect(deleteStore(a.store, { userId: admin, name: "Ada Admin" }, "admin", { companyId: company.id })).rejects.toThrow(/reason/);
    expect((await deleteStore(a.store, { userId: admin, name: "Ada Admin" }, "admin", { companyId: company.id }, "Closed down")).status).toBe("deleted");
    const [row] = await db.select().from(storeDeletions).where(eq(storeDeletions.storeId, a.store));
    expect(row).toMatchObject({ via: "admin", reason: "Closed down", deletedBy: admin });
    const [event] = await db.select().from(platformEvents).where(eq(platformEvents.targetId, a.store));
    expect(event).toMatchObject({ action: "store_deleted", targetKind: "store", reason: "Closed down", companyId: company.id, actorName: "Ada Admin" });
    const [co] = await db.select().from(companyEvents).where(eq(companyEvents.companyId, company.id));
    expect(co).toMatchObject({ event: "store_deleted", actorName: "Liminal Bloom", actorId: null });
  });

  it("a wrong company pin deletes nothing and records nothing", async () => {
    const owner = await makeBareAccount("pin-owner");
    const company = await makeCompany("pin-co", owner);
    const a = await makeCompanyStore(company.id, null, "pin-a");
    expect(await deleteStore(a.store, actor, "store", { companyId: null })).toEqual({ status: "changed" });
    const solo = await storeWithPlanogram("pin-solo");
    expect(await deleteStore(solo.store, actor, "company", { companyId: company.id })).toEqual({ status: "changed" });
    for (const id of [a.store, solo.store]) {
      expect((await db.select({ id: organization.id }).from(organization).where(eq(organization.id, id))).length).toBe(1);
      expect(await db.select({ id: storeDeletions.id }).from(storeDeletions).where(eq(storeDeletions.storeId, id))).toEqual([]);
    }
    expect(await db.select({ id: companyEvents.id }).from(companyEvents).where(eq(companyEvents.companyId, company.id))).toEqual([]);
  });

  it("a store that changes company between the read and the delete rolls everything back", async () => {
    const owner = await makeBareAccount("race-owner");
    const company = await makeCompany("race-co", owner);
    const solo = await storeWithPlanogram("race-solo");
    const asker = await makeBareAccount("race-asker");
    await db.insert(companyRequests).values({ requesterId: asker, companyName: "T-del race", kind: "upgrade", storeId: solo.store, storeName: "Race" });
    // The pin says standalone, the store becomes a company's after the read: the withdraw ran first and must be undone with the rest.
    const join = () => db.execute(sql`insert into store_profiles (store_id, company_id) values (${solo.store}, ${company.id})`).then(() => undefined);
    expect(await deleteStore(solo.store, actor, "store", { companyId: null }, undefined, join)).toEqual({ status: "changed" });
    expect((await db.select({ id: organization.id }).from(organization).where(eq(organization.id, solo.store))).length).toBe(1);
    expect(await db.select({ id: storeDeletions.id }).from(storeDeletions).where(eq(storeDeletions.storeId, solo.store))).toEqual([]);
    const [req] = await db.select().from(companyRequests).where(eq(companyRequests.requesterId, asker));
    expect(req.status).toBe("pending");
  });

  it("withdraws a pending upgrade request for the store", async () => {
    const solo = await storeWithPlanogram("up-solo");
    const asker = await makeBareAccount("up-asker");
    await db.insert(companyRequests).values({ requesterId: asker, companyName: "T-del up", kind: "upgrade", storeId: solo.store, storeName: "Downtown" });
    expect((await deleteStore(solo.store, actor, "store", { companyId: null })).status).toBe("deleted");
    const [req] = await db.select().from(companyRequests).where(eq(companyRequests.requesterId, asker));
    expect(req).toMatchObject({ status: "withdrawn", storeId: null, storeName: "Downtown" });
  });
});
