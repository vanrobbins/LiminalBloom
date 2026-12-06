// Migration 0044 against the dev database: store_deletions (insert-only but for cleanup, owner-only) and the upgrade kind
// on company_requests (0.8.10 spec §3). Postgres is the thing under test. Rows in store_deletions can never be deleted, so each
// test marks its own cleaned (an allowed update) and the dev sweep ignores them.

import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { companyRequests, storeDeletions } from "@/db/schema";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeBareAccount } from "@/lib/companies/test-companies";
import { dropStores, makeStore } from "@/lib/products/test-stores";

afterAll(async () => {
  await db.update(storeDeletions).set({ cleanupDoneAt: new Date() }).where(sql`${storeDeletions.storeName} like 'T0044 %' and ${storeDeletions.cleanupDoneAt} is null`);
  await db.delete(companyRequests).where(sql`${companyRequests.companyName} like 'T0044 %'`);
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const deletion = (over: Partial<typeof storeDeletions.$inferInsert> = {}) => ({
  storeId: `gone_${randomUUID().slice(0, 8)}`,
  storeName: "T0044 Downtown",
  storeSlug: "t0044",
  rooms: ["store:x"],
  via: "store",
  deletedByName: "Sam",
  counts: { products: 1, planograms: 2, fixtures: 3, people: 4 },
  // Already clean, so the dev sweep never picks a test row up.
  cleanupDoneAt: new Date(),
  ...over,
});
const insert = async (over: Partial<typeof storeDeletions.$inferInsert> = {}) => (await db.insert(storeDeletions).values(deletion(over)).returning({ id: storeDeletions.id }))[0].id;

describe("store_deletions", () => {
  it("refuses DELETE, TRUNCATE and any update but the cleanup columns", async () => {
    const id = await insert();
    expect(await dbRefusal(db.delete(storeDeletions).where(eq(storeDeletions.id, id)))).toMatch(/only takes cleanup updates \(DELETE refused\)/);
    expect(await dbRefusal(db.execute(sql`truncate store_deletions`))).toMatch(/\(TRUNCATE refused\)/);
    expect(await dbRefusal(db.update(storeDeletions).set({ storeName: "T0044 Other" }).where(eq(storeDeletions.id, id)))).toMatch(/\(UPDATE refused\)/);
    expect(await dbRefusal(db.update(storeDeletions).set({ reason: "x" }).where(eq(storeDeletions.id, id)))).toMatch(/\(UPDATE refused\)/);
  });

  it("allows the cleanup columns to change", async () => {
    const id = await insert({ cleanupDoneAt: null });
    await db.update(storeDeletions).set({ cleanupTries: 1 }).where(eq(storeDeletions.id, id));
    await db.update(storeDeletions).set({ cleanupDoneAt: new Date() }).where(eq(storeDeletions.id, id));
    const [row] = await db.select().from(storeDeletions).where(eq(storeDeletions.id, id));
    expect(row.cleanupTries).toBe(1);
    expect(row.cleanupDoneAt).not.toBeNull();
  });

  it("clears deleted_by when that account is deleted, and keeps the row", async () => {
    const who = await makeBareAccount("deleter");
    const id = await insert({ deletedBy: who });
    await db.delete(user).where(eq(user.id, who));
    const [row] = await db.select().from(storeDeletions).where(eq(storeDeletions.id, id));
    expect(row.deletedBy).toBeNull();
  });

  it("holds via and reason together: a reason only for admin", async () => {
    expect(await dbRefusal(db.insert(storeDeletions).values(deletion({ via: "admin" })))).toMatch(/store_deletions_reason/);
    expect(await dbRefusal(db.insert(storeDeletions).values(deletion({ via: "store", reason: "why" })))).toMatch(/store_deletions_reason/);
    expect(await dbRefusal(db.insert(storeDeletions).values(deletion({ via: "robot" })))).toMatch(/store_deletions_via/);
    await insert({ via: "admin", reason: "Closed down" });
  });

  it("has row-level security on and no access for the store role", async () => {
    const store = await makeStore("t0044-rls");
    const [flag] = (await db.execute(sql`select relrowsecurity from pg_class where relname = 'store_deletions'`)).rows as { relrowsecurity: boolean }[];
    expect(flag.relrowsecurity).toBe(true);
    expect(await dbRefusal(withStore(store, [db.execute(sql`select 1 from store_deletions`)]))).toMatch(/permission denied for table store_deletions/);
  });
});

describe("company_requests upgrade kind", () => {
  const request = async (requesterId: string, over: Partial<typeof companyRequests.$inferInsert> = {}) =>
    db.insert(companyRequests).values({ requesterId, companyName: "T0044 Co", ...over });

  it("defaults to new, and an upgrade must name its store", async () => {
    const who = await makeBareAccount("req-a");
    await request(who);
    const [row] = await db.select().from(companyRequests).where(eq(companyRequests.requesterId, who));
    expect(row.kind).toBe("new");
    expect(row.storeId).toBeNull();
    const other = await makeBareAccount("req-b");
    expect(await dbRefusal(request(other, { kind: "upgrade" }))).toMatch(/company_requests_upgrade_store/);
    expect(await dbRefusal(request(other, { kind: "new", storeName: "Downtown" }))).toMatch(/company_requests_upgrade_store/);
  });

  it("allows one pending upgrade per store and clears store_id when the store goes", async () => {
    const store = await makeStore("t0044-up");
    const a = await makeBareAccount("up-a");
    const b = await makeBareAccount("up-b");
    await request(a, { kind: "upgrade", storeId: store, storeName: "Downtown" });
    expect(await dbRefusal(request(b, { kind: "upgrade", storeId: store, storeName: "Downtown" }))).toMatch(/company_requests_store_pending_unique/);
    await dropStores();
    const [row] = await db.select().from(companyRequests).where(eq(companyRequests.requesterId, a));
    expect(row.storeId).toBeNull();
    expect(row.storeName).toBe("Downtown");
  });
});
