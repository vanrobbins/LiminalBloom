// Sizes, stock and its ledger (0.7.4 spec 3.3b, 3.4, 12.1). `store_products.quantity` is a cache of
// stock_movements: the sum of a row's deltas. Migration 0028 adds what drizzle-kit cannot write: the
// insert-only trigger on stock_movements, row-level security (store_isolation on the store's own
// tables, catalog_isolation on product_sizes, no policy and no grant on stock_allocations) and grants.

import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { organization, user } from "../auth-schema";

import { catalogs, storeProducts } from "./catalogs";
import { mapCreatedAt } from "./columns";
import { companies } from "./companies";
import { products } from "./products";

const storeKey = () =>
  text("store_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

/** A size inside a colorway ("30", "M"), with the SKU the weekly log matches first. */
export const productSizes = pgTable(
  "product_sizes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    catalogId: uuid("catalog_id")
      .notNull()
      .references(() => catalogs.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull(),
    label: text("label").notNull(),
    sku: text("sku"),
    position: integer("position").notNull().default(0),
    createdAt: mapCreatedAt(),
  },
  (t) => [
    foreignKey({ name: "product_sizes_product_fk", columns: [t.catalogId, t.productId], foreignColumns: [products.catalogId, products.id] }).onDelete("cascade"),
    uniqueIndex("product_sizes_catalog_id_unique").on(t.catalogId, t.id),
    uniqueIndex("product_sizes_label_unique").on(t.productId, sql`lower(${t.label})`),
    uniqueIndex("product_sizes_sku_unique").on(t.catalogId, sql`lower(${t.sku})`),
    check("product_sizes_label_length", sql`char_length(${t.label}) between 1 and 20`),
  ],
);

/** A store's stock of one size; the colorway's `store_products.quantity` is their sum. */
export const storeSizeStock = pgTable(
  "store_size_stock",
  {
    storeId: text("store_id").notNull(),
    productId: uuid("product_id").notNull(),
    sizeId: uuid("size_id")
      .notNull()
      .references(() => productSizes.id, { onDelete: "cascade" }),
    quantity: integer("quantity"),
  },
  (t) => [
    primaryKey({ name: "store_size_stock_pkey", columns: [t.storeId, t.sizeId] }),
    foreignKey({ name: "store_size_stock_product_fk", columns: [t.storeId, t.productId], foreignColumns: [storeProducts.storeId, storeProducts.productId] }).onDelete("cascade"),
    check("store_size_stock_quantity", sql`${t.quantity} between 0 and 99999`),
  ],
);

/** One weekly stock log a store uploaded. A later upload of the same week marks the old one `replaced`. */
export const stockReports = pgTable(
  "stock_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: storeKey(),
    // The Monday of the week, in the store's time zone.
    weekStart: date("week_start", { mode: "string" }).notNull(),
    state: text("state").notNull().default("current"),
    fileName: text("file_name").notNull(),
    // The column mapping used; next week's first guess.
    columns: jsonb("columns").$type<Record<string, unknown>>().notNull().default({}),
    linesApplied: integer("lines_applied").notNull().default(0),
    linesSkipped: integer("lines_skipped").notNull().default(0),
    submittedBy: text("submitted_by").references(() => user.id, { onDelete: "set null" }),
    submittedByName: text("submitted_by_name").notNull(),
    createdAt: mapCreatedAt(),
  },
  (t) => [
    // The target of the lines' and movements' keys: a line can only name a report of its own store.
    unique("stock_reports_store_id_unique").on(t.storeId, t.id),
    uniqueIndex("stock_reports_current_unique").on(t.storeId, t.weekStart).where(sql`${t.state} = 'current'`),
    index("stock_reports_store_week_idx").on(t.storeId, sql`${t.weekStart} desc`),
    check("stock_reports_state", sql`${t.state} in ('current', 'replaced')`),
  ],
);

/** What a log said about one product (or one size of it). */
export const stockReportLines = pgTable(
  "stock_report_lines",
  {
    reportId: uuid("report_id").notNull(),
    storeId: text("store_id").notNull(),
    productId: uuid("product_id").notNull(),
    // Null on a colorway without sizes. One row per colorway or per size: see the key below.
    sizeId: uuid("size_id").references(() => productSizes.id, { onDelete: "no action" }),
    onHand: integer("on_hand"),
    sold: integer("sold"),
  },
  (t) => [
    // Spec 3.3b keys a line by (report_id, product_id); a size makes several lines per product, so the key holds the size too.
    uniqueIndex("stock_report_lines_unique").on(t.reportId, t.productId, sql`coalesce(${t.sizeId}, '00000000-0000-0000-0000-000000000000'::uuid)`),
    foreignKey({ name: "stock_report_lines_report_fk", columns: [t.storeId, t.reportId], foreignColumns: [stockReports.storeId, stockReports.id] }).onDelete("cascade"),
    foreignKey({ name: "stock_report_lines_product_fk", columns: [t.storeId, t.productId], foreignColumns: [storeProducts.storeId, storeProducts.productId] }).onDelete("cascade"),
    check("stock_report_lines_on_hand", sql`${t.onHand} between 0 and 99999`),
    check("stock_report_lines_sold", sql`${t.sold} between 0 and 99999`),
    check("stock_report_lines_has_value", sql`${t.onHand} is not null or ${t.sold} is not null`),
  ],
);

/** A company's send of stock to a store or a group: the company-side record. Owner-only (no policy, no grant). */
export const stockAllocations = pgTable(
  "stock_allocations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: text("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    catalogId: uuid("catalog_id").notNull(),
    productId: uuid("product_id").notNull(),
    // Never written (0.7.9 council): a send's sizes live in by_volume. Stays null; no migration.
    sizeId: uuid("size_id").references(() => productSizes.id, { onDelete: "no action" }),
    targetKind: text("target_kind").notNull(),
    targetId: text("target_id"),
    // Copied: "West", "High", "Cold", a store's name.
    targetName: text("target_name").notNull(),
    quantityPerStore: integer("quantity_per_store"),
    // One number per volume group instead: {"<volume_group_id>": 12, "none": 0}.
    byVolume: jsonb("by_volume").$type<Record<string, unknown>>(),
    storesReached: integer("stores_reached").notNull(),
    storesSkipped: integer("stores_skipped").notNull(),
    // The browser's token: a double tap sends once.
    requestId: uuid("request_id").notNull(),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    actorName: text("actor_name").notNull(),
    createdAt: mapCreatedAt(),
  },
  (t) => [
    foreignKey({ name: "stock_allocations_product_fk", columns: [t.catalogId, t.productId], foreignColumns: [products.catalogId, products.id] }).onDelete("cascade"),
    unique("stock_allocations_request_unique").on(t.requestId),
    index("stock_allocations_company_idx").on(t.companyId, t.createdAt),
    check("stock_allocations_target_kind", sql`${t.targetKind} in ('store', 'all', 'region', 'volume', 'climate')`),
    check("stock_allocations_quantity_per_store", sql`${t.quantityPerStore} between 1 and 9999`),
    check("stock_allocations_one_amount", sql`num_nonnulls(${t.quantityPerStore}, ${t.byVolume}) = 1`),
  ],
);

/** The insert-only ledger behind `store_products.quantity`: one row per change, with the number it left. */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    storeId: text("store_id").notNull(),
    productId: uuid("product_id").notNull(),
    sizeId: uuid("size_id").references(() => productSizes.id, { onDelete: "no action" }),
    kind: text("kind").notNull(),
    delta: integer("delta").notNull(),
    quantityAfter: integer("quantity_after").notNull(),
    allocationId: uuid("allocation_id").references(() => stockAllocations.id, { onDelete: "cascade" }),
    reportId: uuid("report_id"),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    actorName: text("actor_name").notNull(),
    createdAt: mapCreatedAt(),
  },
  (t) => [
    foreignKey({ name: "stock_movements_product_fk", columns: [t.storeId, t.productId], foreignColumns: [storeProducts.storeId, storeProducts.productId] }).onDelete("cascade"),
    foreignKey({ name: "stock_movements_report_fk", columns: [t.storeId, t.reportId], foreignColumns: [stockReports.storeId, stockReports.id] }).onDelete("cascade"),
    index("stock_movements_product_idx").on(t.storeId, t.productId, sql`${t.createdAt} desc`),
    check("stock_movements_kind", sql`${t.kind} in ('report', 'allocation')`),
    check("stock_movements_quantity_after", sql`${t.quantityAfter} >= 0`),
    check(
      "stock_movements_source",
      sql`(${t.kind} = 'report' and ${t.reportId} is not null and ${t.allocationId} is null) or (${t.kind} = 'allocation' and ${t.allocationId} is not null and ${t.reportId} is null)`,
    ),
  ],
);

export type StockReport = typeof stockReports.$inferSelect;
export type StockReportLine = typeof stockReportLines.$inferSelect;
export type StockAllocation = typeof stockAllocations.$inferSelect;
export type StockMovement = typeof stockMovements.$inferSelect;
export type ProductSize = typeof productSizes.$inferSelect;
