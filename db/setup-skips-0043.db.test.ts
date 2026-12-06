// Migration 0043 against the dev database: store_setup_skips (0.8.9 spec §3). The step check, one row per step,
// row-level security, the grants (no update) and the cascades. Postgres is the thing under test.

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { storeSetupSkips } from "@/db/schema";
import { dropPeople, makePerson } from "@/lib/access/test-roles";
import { dbRefusal } from "@/lib/db/test-errors";
import { withStore } from "@/lib/db/with-store";
import { dropStores, makeStore } from "@/lib/products/test-stores";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const skip = (storeId: string, step = "map", over: Partial<typeof storeSetupSkips.$inferInsert> = {}) => ({ storeId, step, skippedByName: "Sam Lee", ...over });
const rowsOf = (storeId: string) => db.select().from(storeSetupSkips).where(eq(storeSetupSkips.storeId, storeId));

describe("checks and keys", () => {
  it("refuses a step that is not one of the six", async () => {
    const store = await makeStore("ss-check", { roles: false });
    expect(await dbRefusal(db.insert(storeSetupSkips).values(skip(store, "walk")))).toMatch(/"store_setup_skips_step"/);
    for (const step of ["map", "fixtures", "products", "planogram", "team", "ai"]) await db.insert(storeSetupSkips).values(skip(store, step));
    expect(await rowsOf(store)).toHaveLength(6);
  });

  it("keeps one row per step: a second insert with conflict does nothing", async () => {
    const store = await makeStore("ss-pk", { roles: false });
    await db.insert(storeSetupSkips).values(skip(store));
    expect(await dbRefusal(db.insert(storeSetupSkips).values(skip(store)))).toMatch(/store_setup_skips_store_id_step_pk/);
    await db.insert(storeSetupSkips).values(skip(store, "map", { skippedByName: "Jo" })).onConflictDoNothing();
    const rows = await rowsOf(store);
    expect(rows).toHaveLength(1);
    expect(rows[0].skippedByName).toBe("Sam Lee");
  });
});

describe("row-level security and grants", () => {
  it("shows a store its own skips only, and refuses writing another store's", async () => {
    const a = await makeStore("ss-rls-a", { roles: false });
    const b = await makeStore("ss-rls-b", { roles: false });
    await db.insert(storeSetupSkips).values([skip(a), skip(b)]);
    const [rows] = await withStore(a, [db.select().from(storeSetupSkips)]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.storeId === a)).toBe(true);
    expect(await dbRefusal(withStore(a, [db.insert(storeSetupSkips).values(skip(b, "team"))]))).toMatch(/row-level security/);
  });

  it("lets a store delete its own skip and leaves another store's alone", async () => {
    const a = await makeStore("ss-del-a", { roles: false });
    const b = await makeStore("ss-del-b", { roles: false });
    await db.insert(storeSetupSkips).values([skip(a), skip(b)]);
    await withStore(a, [db.delete(storeSetupSkips).where(eq(storeSetupSkips.step, "map"))]);
    expect(await rowsOf(a)).toHaveLength(0);
    expect(await rowsOf(b)).toHaveLength(1);
  });

  it("gives app_store_user no update", async () => {
    const store = await makeStore("ss-noupdate", { roles: false });
    await db.insert(storeSetupSkips).values(skip(store));
    expect(await dbRefusal(withStore(store, [db.update(storeSetupSkips).set({ skippedByName: "Jo" }).where(eq(storeSetupSkips.step, "map"))]))).toMatch(/permission denied for table store_setup_skips/);
  });
});

describe("cascades", () => {
  it("is removed with its store", async () => {
    const store = await makeStore("ss-cascade", { roles: false });
    await db.insert(storeSetupSkips).values(skip(store));
    await db.delete(organization).where(eq(organization.id, store));
    expect(await rowsOf(store)).toHaveLength(0);
  });

  it("keeps the row and the name when the person is deleted", async () => {
    const store = await makeStore("ss-user", { roles: false });
    const { userId } = await makePerson(store, null);
    await db.insert(storeSetupSkips).values(skip(store, "team", { skippedBy: userId }));
    await dropPeople();
    const [row] = await db.select().from(storeSetupSkips).where(and(eq(storeSetupSkips.storeId, store), eq(storeSetupSkips.step, "team")));
    expect(row).toMatchObject({ skippedBy: null, skippedByName: "Sam Lee" });
  });
});
