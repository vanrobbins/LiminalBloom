// Migration 0045 against the dev database: the retention clause on the four insert-only guards, and the terms columns.
// Postgres is the thing under test. A delete passes only with the transaction-local `liminal.retention = on` AND a row
// past its age; everything else the guards refused before is still refused.

import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { companyEvents, keyEvents, platformEvents, storeDeletions } from "@/db/schema";
import { dbRefusal } from "@/lib/db/test-errors";
import { dropPeople } from "@/lib/access/test-roles";
import { dropCompanies, makeBareAccount, makeCompany } from "@/lib/companies/test-companies";
import { dropStores, makeStore } from "@/lib/products/test-stores";

afterAll(async () => {
  await db.update(storeDeletions).set({ cleanupDoneAt: new Date() }).where(sql`${storeDeletions.storeName} like 'T0045 %' and ${storeDeletions.cleanupDoneAt} is null`);
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const OLD = new Date(Date.now() - 25 * 30 * 86_400_000);
const YOUNG = new Date(Date.now() - 23 * 30 * 86_400_000);
const retention = (statement: ReturnType<typeof db.execute>) =>
  db.batch([db.execute(sql`select set_config('liminal.retention', 'on', true)`), statement] as never);

type Case = { name: string; table: string; refusal: RegExp; make: (createdAt: Date) => Promise<string> };

async function cases(): Promise<Case[]> {
  const store = await makeStore("t0045-keys");
  const company = await makeCompany("t0045-co");
  return [
    {
      name: "platform_events",
      table: "platform_events",
      refusal: /platform_events is insert-only \(DELETE refused\)/,
      make: async (createdAt) =>
        (await db.insert(platformEvents).values({ actorName: "T0045", action: "x", targetKind: "user", targetId: "t", targetLabel: "t", reason: "r", createdAt }).returning({ id: platformEvents.id }))[0].id,
    },
    {
      name: "company_events",
      table: "company_events",
      refusal: /company_events is insert-only \(DELETE refused\)/,
      make: async (createdAt) =>
        (await db.insert(companyEvents).values({ companyId: company.id, actorName: "T0045", event: "x", createdAt }).returning({ id: companyEvents.id }))[0].id,
    },
    {
      name: "key_events",
      table: "key_events",
      refusal: /key_events is insert-only \(DELETE refused\)/,
      make: async (createdAt) =>
        (await db.insert(keyEvents).values({ storeId: store, event: "created", keyVersion: 1, createdAt }).returning({ id: keyEvents.id }))[0].id,
    },
    {
      name: "store_deletions",
      table: "store_deletions",
      refusal: /store_deletions only takes cleanup updates \(DELETE refused\)/,
      make: async (createdAt) =>
        (
          await db
            .insert(storeDeletions)
            .values({ storeId: `gone_${randomUUID().slice(0, 8)}`, storeName: "T0045 Old", storeSlug: "t0045", rooms: [], via: "store", deletedByName: "Sam", counts: { products: 0, planograms: 0, fixtures: 0, people: 0 }, cleanupDoneAt: new Date(), createdAt })
            .returning({ id: storeDeletions.id })
        )[0].id,
    },
  ];
}

describe("retention clause on the insert-only guards", () => {
  it("refuses an old row without the setting, a young row with it, and allows an old row with it", async () => {
    for (const c of await cases()) {
      const old = await c.make(OLD);
      const young = await c.make(YOUNG);
      const del = (id: string) => sql`delete from ${sql.raw(`"${c.table}"`)} where id = ${id}`;
      expect(await dbRefusal(db.execute(del(old))), `${c.name} old, no setting`).toMatch(c.refusal);
      expect(await dbRefusal(retention(db.execute(del(young)))), `${c.name} young, setting on`).toMatch(c.refusal);
      await retention(db.execute(del(old)));
      const left = (await db.execute(sql`select id from ${sql.raw(`"${c.table}"`)} where id in (${old}, ${young})`)).rows as { id: string }[];
      expect(left.map((r) => r.id), c.name).toEqual([young]);
    }
  });

  it("does not leave the setting on for the next statement", async () => {
    const [c] = await cases();
    const old = await c.make(OLD);
    await retention(db.execute(sql`select 1`));
    expect(await dbRefusal(db.execute(sql`delete from platform_events where id = ${old}`))).toMatch(c.refusal);
  });

  it("refuses an uncleaned store_deletions row even when old and with the setting", async () => {
    const id = (await db.insert(storeDeletions).values({ storeId: "gone_t0045u", storeName: "T0045 Open", storeSlug: "t0045", rooms: [], via: "store", deletedByName: "Sam", counts: { products: 0, planograms: 0, fixtures: 0, people: 0 }, createdAt: OLD }).returning({ id: storeDeletions.id }))[0].id;
    expect(await dbRefusal(retention(db.execute(sql`delete from store_deletions where id = ${id}`)))).toMatch(/store_deletions only takes cleanup updates \(DELETE refused\)/);
  });

  it("still refuses TRUNCATE and UPDATE, with the setting on", async () => {
    const [c] = await cases();
    const id = await c.make(OLD);
    expect(await dbRefusal(retention(db.execute(sql`truncate platform_events`)))).toMatch(/\(TRUNCATE refused\)/);
    expect(await dbRefusal(retention(db.execute(sql`update platform_events set action = 'y' where id = ${id}`)))).toMatch(/\(UPDATE refused\)/);
  });

  it("still sets actor_id null when the actor's account goes", async () => {
    const who = await makeBareAccount("actor");
    const id = (await db.insert(platformEvents).values({ actorId: who, actorName: "T0045", action: "x", targetKind: "user", targetId: "t", targetLabel: "t", reason: "r" }).returning({ id: platformEvents.id }))[0].id;
    await db.delete(user).where(eq(user.id, who));
    const [row] = await db.select().from(platformEvents).where(eq(platformEvents.id, id));
    expect(row.actorId).toBeNull();
  });
});

describe("terms columns", () => {
  it("are null for a new account and hold a version and a time", async () => {
    const who = await makeBareAccount("terms");
    const [before] = await db.select({ v: user.termsVersion, at: user.termsAcceptedAt }).from(user).where(eq(user.id, who));
    expect(before).toEqual({ v: null, at: null });
    await db.update(user).set({ termsVersion: "2026-12-06", termsAcceptedAt: new Date() }).where(eq(user.id, who));
    const [after] = await db.select({ v: user.termsVersion }).from(user).where(eq(user.id, who));
    expect(after.v).toBe("2026-12-06");
  });
});
