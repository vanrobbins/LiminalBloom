// Product import, server side (0.8.6 spec §4.4). Reads the catalog, checks the rows again with the same
// checkRows the preview used, and writes the ones that pass in one all-or-nothing batch: a per-catalog
// advisory lock, then the new categories (only those a surviving row uses) and the products (and a standalone store's carried rows) in one
// statement that decides duplicates in SQL too. Rows travel as one JSON parameter (0.8.6 I0 spike).

import "server-only";

import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { productCategories, products } from "@/db/schema";
import { companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { withCatalog } from "@/lib/db/with-catalog";
import { withStore } from "@/lib/db/with-store";

import { checkRows, existingOf, type ImportCells, type ImportExisting, type SkippedRow } from "./check";
import type { CatalogCategory } from "./fields";
import { MAX_CATALOG_PRODUCTS } from "./limits";
import { alreadyInCatalog } from "./text";

/** Where the products land: a standalone store's own catalog (and carried by the store), or a company's catalog (carried by nobody). */
export type ImportTarget = { kind: "store"; storeId: string; catalogId: string } | { kind: "company"; catalogId: string };

export type ImportSetup = { status: "ok"; categories: CatalogCategory[]; existing: ImportExisting } | { status: "set-by-company" };
export type ImportOutcome = { status: "saved"; imported: number; skipped: SkippedRow[] } | { status: "set-by-company" } | { status: "over-cap"; cap: number };

/** The advisory lock two imports into one catalog queue on. */
export const importLockKey = (catalogId: string) => `product-import:${catalogId}`;

/** A store's import only runs for a standalone store: a company store's definitions are the company's. */
async function refused(target: ImportTarget): Promise<boolean> {
  return target.kind === "store" && (await companyOfStoreCatalog(target.storeId)) !== null;
}

/** The catalog's categories and the keys a row is compared with, read as the person's role. */
export async function importSetup(target: ImportTarget): Promise<ImportSetup> {
  if (await refused(target)) return { status: "set-by-company" };
  const queries = [
    db.select({ id: productCategories.id, name: productCategories.name }).from(productCategories).where(eq(productCategories.catalogId, target.catalogId)),
    db.select({ styleNumber: products.styleNumber, name: products.name, color: products.color }).from(products).where(eq(products.catalogId, target.catalogId)),
  ] as const;
  const [categories, existing] = target.kind === "store" ? await withStore(target.storeId, queries) : await withCatalog(target.catalogId, queries);
  return { status: "ok", categories, existing: existingOf(existing) };
}

/**
 * Adds the rows that pass the check; those the catalog gained meanwhile come back as skipped. The catalog cap is decided in the
 * insert statement itself (under the catalog lock): a batch that would take the catalog past `cap` writes nothing.
 */
export async function importProducts(target: ImportTarget, rows: ImportCells[], cap = MAX_CATALOG_PRODUCTS): Promise<ImportOutcome> {
  const setup = await importSetup(target);
  if (setup.status !== "ok") return setup;
  const checked = checkRows(rows, setup.categories, setup.existing);
  if (checked.ready.length === 0) return { status: "saved", imported: 0, skipped: checked.skipped };

  const { catalogId } = target;
  const names = new Map(setup.categories.map((c) => [c.id, c.name]));
  const newCategories = checked.newCategories.map((name) => ({ id: randomUUID(), name }));
  const items = checked.ready.map((r) => ({
    id: randomUUID(), row: r.row, name: r.name, style: r.styleNumber, brand: r.brand, color: r.color, price: r.priceCents,
    cat: "id" in r.category ? (names.get(r.category.id) as string) : r.category.newName,
  }));
  const carry = target.kind === "store"
    ? sql`, carry as (insert into store_products (store_id, catalog_id, product_id, status, carried_by) select ${target.storeId}, ${catalogId}, id, 'in_stock', 'store' from ins)`
    : sql``;
  const batch = [
    db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${importLockKey(catalogId)}, 0))`),
    db.execute(sql`
      with v as (select * from jsonb_to_recordset(${JSON.stringify(items)}::jsonb) as t(id uuid, row int, name text, style text, brand text, color text, price int, cat text)),
      fresh0 as (
        select v.* from v
        where not exists (select 1 from products p where p.catalog_id = ${catalogId}
          and ((v.style is not null and lower(p.style_number) = lower(v.style))
            or (v.style is null and lower(btrim(p.name)) = lower(btrim(v.name)) and lower(btrim(p.color)) = lower(btrim(v.color)))))),
      fresh as (
        select * from fresh0
        where (select count(*) from products where catalog_id = ${catalogId}) + (select count(*) from fresh0) <= ${cap}),
      newcat as (
        insert into product_categories (id, catalog_id, name)
        select c.id, ${catalogId}, c.name from jsonb_to_recordset(${JSON.stringify(newCategories)}::jsonb) as c(id uuid, name text)
        where exists (select 1 from fresh where lower(fresh.cat) = lower(c.name))
          and not exists (select 1 from product_categories e where e.catalog_id = ${catalogId} and lower(e.name) = lower(c.name))
        on conflict do nothing returning id, name),
      cats as (select id, name from product_categories where catalog_id = ${catalogId} union all select id, name from newcat),
      ins as (
        insert into products (id, catalog_id, name, style_number, brand, category_id, color, price_cents)
        select fresh.id, ${catalogId}, fresh.name, fresh.style, fresh.brand, c.id, fresh.color, fresh.price
        from fresh join cats c on lower(c.name) = lower(fresh.cat)
        on conflict do nothing returning id)
      ${carry}
      select id, false as capped from ins
      union all select null, true where exists (select 1 from fresh0) and not exists (select 1 from fresh)`),
  ] as const;
  const results = target.kind === "store" ? await withStore(target.storeId, batch) : await withCatalog(catalogId, batch);
  const out = results[1].rows as { id: string | null; capped: boolean }[];
  if (out.some((r) => r.capped)) return { status: "over-cap", cap };
  const inserted = new Set(out.map((r) => r.id));
  const late = checked.ready.flatMap((r, i) => (inserted.has(items[i].id) ? [] : [{ row: r.row, name: r.name, reason: alreadyInCatalog }]));
  return { status: "saved", imported: inserted.size, skipped: [...checked.skipped, ...late].sort((a, b) => a.row - b.row) };
}
