// Shared product catalogs (0.7.3 spec §2). A company has one catalog and a standalone store has
// its own; a store reads the catalog it is attached to through store_catalogs and carries
// products from it through store_products, which holds the per-store state (status, image).
// Migration 0026 adds what drizzle-kit cannot write: the data fill, the collision guard, row-level
// security (catalog_isolation on the catalog tables, store_isolation on store_products) and grants.

import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, pgEnum, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { organization, user } from "../auth-schema";

import { companies } from "./companies";
import { products } from "./products";

// Defined here, above the table that uses it: products.ts and this file import each other, and an enum
// needed at load time cannot come from the half-loaded one.
/**
 * A product's current state on the floor. Postgres enforces that a row can
 * only hold one of these three values, so a typo can never reach the table.
 * Quick Adjust (3.4) reacts to `sold_out` and `on_sale`.
 */
export const productStatus = pgEnum("product_status", [
  "in_stock",
  "sold_out",
  "on_sale",
]);

/** A catalog of products and categories: one per company, or one per standalone store (exactly one owner). */
export const catalogs = pgTable(
  "catalogs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: text("company_id")
      .unique()
      .references(() => companies.id, { onDelete: "cascade" }),
    storeId: text("store_id")
      .unique()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("catalogs_one_owner", sql`num_nonnulls(${t.companyId}, ${t.storeId}) = 1`)],
);

/** Which catalog a store reads. Every store has exactly one row. */
export const storeCatalogs = pgTable(
  "store_catalogs",
  {
    storeId: text("store_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    catalogId: uuid("catalog_id")
      .notNull()
      .references(() => catalogs.id, { onDelete: "cascade" }),
  },
  (t) => [
    // The target of store_products' key: a store can only carry products of its own catalog.
    unique("store_catalogs_store_catalog_unique").on(t.storeId, t.catalogId),
    index("store_catalogs_catalog_idx").on(t.catalogId),
  ],
);

/** A product a store carries, with that store's own status and image. Places point here, restrict. */
export const storeProducts = pgTable(
  "store_products",
  {
    storeId: text("store_id").notNull(),
    catalogId: uuid("catalog_id").notNull(),
    productId: uuid("product_id").notNull(),
    status: productStatus("status").notNull().default("in_stock"),
    imageOverride: text("image_override"),
    // On hand, a cache of the stock_movements ledger; null = no log yet (0.7.4 spec 3.3).
    quantity: integer("quantity"),
    // Who put the row there: the store's own Carry, or a company assignment's fan-out. Un-assign removes only the latter.
    carriedBy: text("carried_by").notNull().default("store"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "store_products_pkey", columns: [t.storeId, t.productId] }),
    foreignKey({
      name: "store_products_store_catalog_fk",
      columns: [t.storeId, t.catalogId],
      foreignColumns: [storeCatalogs.storeId, storeCatalogs.catalogId],
    }).onDelete("cascade"),
    foreignKey({
      name: "store_products_product_fk",
      columns: [t.catalogId, t.productId],
      foreignColumns: [products.catalogId, products.id],
    }).onDelete("cascade"),
    index("store_products_catalog_product_idx").on(t.catalogId, t.productId),
    check("store_products_carried_by", sql`${t.carriedBy} in ('store', 'assignment')`),
    check("store_products_quantity", sql`${t.quantity} between 0 and 99999`),
  ],
);

/** A company's standing instruction to carry a product in every store ('all') or a region's stores ('region'). */
export const catalogAssignments = pgTable(
  "catalog_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    catalogId: uuid("catalog_id")
      .notNull()
      .references(() => catalogs.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull(),
    // Text with a check, not an enum: 0.7.4 added 'volume' (group_id = a volume group id) and 'climate' (hot, cold, temperate) by changing the check only.
    groupKind: text("group_kind").notNull(),
    groupId: text("group_id"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "catalog_assignments_product_fk",
      columns: [t.catalogId, t.productId],
      foreignColumns: [products.catalogId, products.id],
    }).onDelete("cascade"),
    check("catalog_assignments_group_kind", sql`${t.groupKind} in ('all', 'region', 'volume', 'climate')`),
    check("catalog_assignments_group_id", sql`(${t.groupKind} = 'all') = (${t.groupId} is null)`),
    check("catalog_assignments_climate_id", sql`${t.groupKind} <> 'climate' or ${t.groupId} in ('hot', 'cold', 'temperate')`),
    uniqueIndex("catalog_assignments_unique").on(t.productId, t.groupKind, sql`coalesce(${t.groupId}, '')`),
    index("catalog_assignments_group_idx").on(t.catalogId, t.groupKind, t.groupId),
  ],
);

export type Catalog = typeof catalogs.$inferSelect;
export type StoreCatalog = typeof storeCatalogs.$inferSelect;
export type StoreProduct = typeof storeProducts.$inferSelect;
export type NewStoreProduct = typeof storeProducts.$inferInsert;
export type CatalogAssignment = typeof catalogAssignments.$inferSelect;
