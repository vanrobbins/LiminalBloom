// Writes to a company's catalog (products and categories) run through here (0.7.3 spec §2.5, §7).
// Same shape as withStore, but scoped to a catalog: app.catalog_id is set and app.store_id is
// blanked, so no store policy can match (store_products is unreachable here).
//
// catalogId never comes from a request. It comes from store_catalogs (catalogIdFor) or from the
// company guard (catalogIdForCompany), which have already checked who is asking.

import "server-only";

import { eq, sql } from "drizzle-orm";
import type { BatchItem, BatchResponse } from "drizzle-orm/batch";

import { db } from "@/db";
import { catalogs, storeCatalogs } from "@/db/schema";

type Queries = readonly [BatchItem<"pg">, ...BatchItem<"pg">[]];

export async function withCatalog<Q extends Queries>(
  catalogId: string,
  queries: Q,
): Promise<BatchResponse<Q>> {
  if (!catalogId) {
    throw new Error("withCatalog needs a catalog id.");
  }

  const results = await db.batch([
    db.execute(sql`select set_config('app.store_id', '', true)`),
    db.execute(sql`select set_config('app.catalog_id', ${catalogId}, true)`),
    db.execute(sql`set local role app_store_user`),
    ...queries,
  ]);

  // Drop the three setup results.
  return results.slice(3) as unknown as BatchResponse<Q>;
}

/** The catalog a store reads, read as the owner. Throws when the store has none. */
export async function catalogIdFor(storeId: string): Promise<string> {
  const [row] = await db.select({ id: storeCatalogs.catalogId }).from(storeCatalogs).where(eq(storeCatalogs.storeId, storeId));
  if (!row) throw new Error("This store has no catalog.");
  return row.id;
}

/** A company's catalog, read as the owner. Throws when the company has none. */
export async function catalogIdForCompany(companyId: string): Promise<string> {
  const [row] = await db.select({ id: catalogs.id }).from(catalogs).where(eq(catalogs.companyId, companyId));
  if (!row) throw new Error("This company has no catalog.");
  return row.id;
}
