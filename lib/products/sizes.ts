// A colorway's sizes (0.7.4 spec §12.1): label, the SKU the weekly log matches first, and their order. Written
// by the catalog owner only, through withCatalog, like styles.ts. A size with stock history (a log line,
// a movement or a send) cannot be deleted: the keys on those tables are NO ACTION, so the ledger always adds
// up (DECISIONS 12-01). Deleting the colorway itself still takes its sizes.

import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq, sql, type SQL } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { db } from "@/db";
import { productSizes } from "@/db/schema";
import { withCatalog } from "@/lib/db/with-catalog";

import { databaseError } from "./errors";
import type { SizeInput } from "./style-schemas";
import { attempt, guarded, type SaveOutcome } from "./write";

export const sizeHasStockText = "This size has stock history, so it can't be deleted. Rename it instead.";

export type DeleteSizeOutcome = SaveOutcome | { status: "has-stock"; message: string };

const guardedInsert = (insert: SQL): BatchItem<"pg"> =>
  db.execute(sql`with changed as (${insert}) select layout_assert((select count(*) from changed) = 1, 'product')`);

const sizeWhere = (catalogId: string, id: string) => and(eq(productSizes.id, id), eq(productSizes.catalogId, catalogId));

/** Adds sizes to a colorway, last in its order; "not-found" when the colorway is not in this catalog. */
export function addSizes(catalogId: string, productId: string, sizes: readonly SizeInput[]): Promise<SaveOutcome<{ ids: string[] }>> {
  return attempt(async () => {
    const ids = sizes.map(() => randomUUID());
    // One statement per size: each reads the order the one before it left.
    await withCatalog(
      catalogId,
      sizes.map((size, i) =>
        guardedInsert(sql`
          insert into product_sizes (id, catalog_id, product_id, label, sku, position)
          select ${ids[i]}::uuid, p.catalog_id, p.id, ${size.label}, ${size.sku},
            (select coalesce(max(s.position), -1) + 1 from product_sizes s where s.product_id = p.id)
          from products p where p.id = ${productId}::uuid and p.catalog_id = ${catalogId}::uuid
          returning id`),
      ) as [BatchItem<"pg">, ...BatchItem<"pg">[]],
    );
    return { status: "saved" as const, ids };
  }).then((outcome) => (outcome.status === "conflict" ? { status: "not-found" as const } : outcome));
}

function edit(catalogId: string, id: string, set: { label: string } | { sku: string | null }): Promise<SaveOutcome> {
  return attempt(async () => {
    await withCatalog(catalogId, [guarded(db.update(productSizes).set(set).where(sizeWhere(catalogId, id)).returning({ id: productSizes.id }), "size")]);
    return { status: "saved" as const };
  }).then((outcome) => (outcome.status === "conflict" ? { status: "not-found" as const } : outcome));
}

export const renameSize = (catalogId: string, id: string, label: string) => edit(catalogId, id, { label });

/** Unique per catalog, any case. Null clears it. */
export const setSizeSku = (catalogId: string, id: string, sku: string | null) => edit(catalogId, id, { sku });

/** `sizeIds` must be exactly the colorway's sizes, first to last. */
export function reorderSizes(catalogId: string, productId: string, sizeIds: readonly string[]): Promise<SaveOutcome> {
  return attempt(async () => {
    const list = sql.join(sizeIds.map((id) => sql`${id}::uuid`), sql`, `);
    await withCatalog(catalogId, [
      db.execute(sql`
        with changed as (
          update product_sizes s set position = v.pos - 1
          from unnest(array[${list}]) with ordinality as v(id, pos)
          where s.id = v.id and s.product_id = ${productId}::uuid and s.catalog_id = ${catalogId}::uuid
          returning s.id)
        select layout_assert((select count(*) from changed) = ${sizeIds.length}
          and (select count(*) from product_sizes where product_id = ${productId}::uuid) = ${sizeIds.length}, 'sizes')`),
    ]);
    return { status: "saved" as const };
  });
}

export async function deleteSize(catalogId: string, id: string): Promise<DeleteSizeOutcome> {
  try {
    const [deleted] = await withCatalog(catalogId, [db.delete(productSizes).where(sizeWhere(catalogId, id)).returning({ id: productSizes.id })] as const);
    return deleted.length === 1 ? { status: "saved" } : { status: "not-found" };
  } catch (error) {
    // The NO ACTION keys on the ledger, the log lines and the sends.
    if (databaseError(error)?.code === "23503") return { status: "has-stock", message: sizeHasStockText };
    throw error;
  }
}
