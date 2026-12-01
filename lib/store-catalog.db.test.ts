// A store made through Better Auth has its own catalog and the store_catalogs row that points at it (0.7.3 §4.4),
// against the dev database with the real creation hook. giveStoreItsCatalog is safe to repeat.

import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { catalogs, storeCatalogs } from "@/db/schema";
import { auth } from "@/lib/auth";
import { dropCompanies, makeBareAccount } from "@/lib/companies/test-companies";

import { giveStoreItsCatalog } from "./store-catalog";

const made: string[] = [];
afterAll(async () => {
  if (made.length) await db.delete(organization).where(inArray(organization.id, made));
  await dropCompanies();
});

describe("a new store's catalog", { timeout: 60_000 }, () => {
  it("the creation hook gives it a catalog of its own and the row that reads it, and repeating changes nothing", async () => {
    const owner = await makeBareAccount("cat-new");
    const store = await auth.api.createOrganization({ body: { name: "Catalog Test", slug: `cat-${randomUUID().slice(0, 8)}`, userId: owner, keepCurrentActiveOrganization: true } });
    if (!store) throw new Error("store not made");
    made.push(store.id);
    const own = await db.select({ id: catalogs.id }).from(catalogs).where(eq(catalogs.storeId, store.id));
    expect(own).toHaveLength(1);
    expect(await db.select({ catalogId: storeCatalogs.catalogId }).from(storeCatalogs).where(eq(storeCatalogs.storeId, store.id))).toEqual([{ catalogId: own[0].id }]);
    await giveStoreItsCatalog(store.id);
    expect(await db.select({ id: catalogs.id }).from(catalogs).where(eq(catalogs.storeId, store.id))).toEqual(own);
  });
});
