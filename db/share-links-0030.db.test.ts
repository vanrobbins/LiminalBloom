// Migration 0030 against the dev database: the share links table (0.7.6 spec §3). Row-level security, the missing
// delete grant, the expiry and turned-off checks, the unique token hash and the cascade. Postgres is the thing under test.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { planogramShareLinks, planograms } from "@/db/schema";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { storeWithPlanogram, type AdjustSetup } from "@/lib/planograms/test-adjustments";
import { dropStores } from "@/lib/products/test-stores";

afterAll(dropStores);

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const now = Date.now();
let counter = 0;
const link = (s: AdjustSetup, over: Partial<typeof planogramShareLinks.$inferInsert> = {}) => ({
  storeId: s.store,
  planogramId: s.planogramId,
  tokenHash: `hash-${s.store}-${++counter}`,
  createdByName: "Jo",
  createdAt: new Date(now),
  expiresAt: new Date(now + 7 * DAY),
  ...over,
});
const make = async (s: AdjustSetup, over: Partial<typeof planogramShareLinks.$inferInsert> = {}) =>
  (await db.insert(planogramShareLinks).values(link(s, over)).returning({ id: planogramShareLinks.id }))[0].id;

describe("defaults", () => {
  it("starts active, unopened and counting from zero", async () => {
    const s = await storeWithPlanogram("sl-defaults");
    const id = await make(s);
    const [row] = await db.select().from(planogramShareLinks).where(eq(planogramShareLinks.id, id));
    expect(row).toMatchObject({ openCount: 0, lastOpenedAt: null, turnedOffAt: null, turnedOffByName: null, createdBy: null });
  });
});

describe("checks", () => {
  it("refuses an expiry more than 30 days and an hour out, and accepts the limit", async () => {
    const s = await storeWithPlanogram("sl-expiry");
    const check = /"planogram_share_links_expiry"/;
    expect(await dbRefusal(make(s, { expiresAt: new Date(now + 30 * DAY + HOUR + 1000) }))).toMatch(check);
    expect(await dbRefusal(make(s, { expiresAt: new Date(now + 31 * DAY) }))).toMatch(check);
    await make(s, { expiresAt: new Date(now + 30 * DAY) });
    await make(s, { expiresAt: new Date(now + 30 * DAY + HOUR) });
  });

  it("refuses an expiry at or before creation", async () => {
    const s = await storeWithPlanogram("sl-expiry-past");
    const check = /"planogram_share_links_expiry"/;
    expect(await dbRefusal(make(s, { expiresAt: new Date(now) }))).toMatch(check);
    expect(await dbRefusal(make(s, { expiresAt: new Date(now - DAY) }))).toMatch(check);
  });

  it("turns off with a name and a time together, never one alone", async () => {
    const s = await storeWithPlanogram("sl-off");
    const check = /"planogram_share_links_turned_off"/;
    expect(await dbRefusal(make(s, { turnedOffAt: new Date() }))).toMatch(check);
    expect(await dbRefusal(make(s, { turnedOffByName: "Jo" }))).toMatch(check);
    await make(s, { turnedOffAt: new Date(), turnedOffByName: "Jo" });
  });

  it("refuses a planogram from another store", async () => {
    const s = await storeWithPlanogram("sl-fk");
    const other = await storeWithPlanogram("sl-fk-other");
    expect(await dbRefusal(make(s, { planogramId: other.planogramId }))).toMatch(/"planogram_share_links_planogram_fk"/);
  });
});

describe("token hash", () => {
  it("is unique across the whole table", async () => {
    const a = await storeWithPlanogram("sl-uniq-a");
    const b = await storeWithPlanogram("sl-uniq-b");
    await make(a, { tokenHash: "same-hash-0030" });
    expect(await dbRefusal(make(b, { tokenHash: "same-hash-0030" }))).toMatch(/planogram_share_links_token_hash_unique/);
  });
});

describe("row-level security and grants", () => {
  it("shows a store its own links only, and refuses writing another store's", async () => {
    const a = await storeWithPlanogram("sl-rls-a");
    const b = await storeWithPlanogram("sl-rls-b");
    await make(a);
    await make(b);
    const [rows] = await withStore(a.store, [db.select().from(planogramShareLinks)]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.storeId === a.store)).toBe(true);
    expect(await dbRefusal(withStore(a.store, [db.insert(planogramShareLinks).values(link(b))]))).toMatch(/row-level security/);
  });

  it("lets a store write and update its own links, and leaves another store's alone", async () => {
    const a = await storeWithPlanogram("sl-rls-wa");
    const b = await storeWithPlanogram("sl-rls-wb");
    const idB = await make(b);
    const idA = crypto.randomUUID();
    const off = { turnedOffAt: new Date(), turnedOffByName: "Jo" };
    await withStore(a.store, [
      db.insert(planogramShareLinks).values(link(a, { id: idA })),
      db.update(planogramShareLinks).set(off).where(eq(planogramShareLinks.id, idA)),
      db.update(planogramShareLinks).set(off).where(eq(planogramShareLinks.id, idB)),
    ]);
    expect((await db.select().from(planogramShareLinks).where(eq(planogramShareLinks.id, idA)))[0].turnedOffByName).toBe("Jo");
    expect((await db.select().from(planogramShareLinks).where(eq(planogramShareLinks.id, idB)))[0].turnedOffAt).toBeNull();
  });

  it("gives app_store_user no delete", async () => {
    const s = await storeWithPlanogram("sl-nodelete");
    await make(s);
    expect(await dbRefusal(withStore(s.store, [db.delete(planogramShareLinks)]))).toMatch(/permission denied for table planogram_share_links/);
  });
});

describe("cascades", () => {
  it("takes every link of a planogram with it", async () => {
    const s = await storeWithPlanogram("sl-cascade");
    await make(s);
    await make(s);
    await db.delete(planograms).where(eq(planograms.id, s.planogramId));
    expect(await db.select().from(planogramShareLinks).where(eq(planogramShareLinks.storeId, s.store))).toEqual([]);
  });
});
