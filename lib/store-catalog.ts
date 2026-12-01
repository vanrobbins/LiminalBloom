// A new store's catalog (0.7.3, spec §4.4): every store reads exactly one catalog through store_catalogs, so a store
// starts with a catalog of its own. A company store has it replaced by the company's in addCompanyStore. Runs as the
// table owner, like giveStoreItsRoles; safe to repeat.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

export async function giveStoreItsCatalog(storeId: string): Promise<void> {
  if (!storeId) throw new Error("giveStoreItsCatalog needs a store id.");
  await db.batch([
    db.execute(sql`insert into catalogs (store_id) values (${storeId}) on conflict (store_id) do nothing`),
    db.execute(sql`
      insert into store_catalogs (store_id, catalog_id)
      select ${storeId}::text, id from catalogs where store_id = ${storeId}
      on conflict (store_id) do nothing`),
  ]);
}
