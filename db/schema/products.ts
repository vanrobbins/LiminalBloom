// Products and their categories.

import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { catalogs } from "./catalogs";

/** The pattern drawn over a product's drawing (Week 6.5 spec §4.4). */
export const productTexture = pgEnum("product_texture", ["solid", "stripes", "check", "dots", "denim", "rib"]);

/**
 * A catalog's product categories, each with the footprint its products take by
 * default (§3.9 item 6). Products only store an override when they differ, so
 * a VM Lead sets a category once and adjusts the exceptions (§10 risk table).
 * Defined above `products` because products reference it.
 */
export const productCategories = pgTable(
  "product_categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    catalogId: uuid("catalog_id")
      .notNull()
      .references(() => catalogs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sideHungColumns: integer("side_hung_columns").notNull().default(2),
    sideHungRows: integer("side_hung_rows").notNull().default(3),
    faceOutColumns: integer("face_out_columns").notNull().default(4),
    faceOutRows: integer("face_out_rows").notNull().default(3),
    foldedColumns: integer("folded_columns").notNull().default(4),
    foldedRows: integer("folded_rows").notNull().default(2),
    // The default a product inherits while its own is null (Week 6.5 spec §3.4); "" means none.
    sizeRange: text("size_range").notNull().default(""),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // The target of products' (catalog_id, category_id) key: a product can only
    // ever point at a category of its own catalog.
    uniqueIndex("product_categories_catalog_id_unique").on(t.catalogId, t.id),
    uniqueIndex("product_categories_name_unique").on(t.catalogId, sql`lower(${t.name})`),
    index("product_categories_name_trgm").using("gin", sql`lower(${t.name}) gin_trgm_ops`),
    // Columns are half a foot (DECISIONS 10-12); rows are levels.
    check(
      "product_categories_ranges",
      sql`${t.sideHungColumns} between 1 and 48 and ${t.sideHungRows} between 1 and 24 and ${t.faceOutColumns} between 1 and 48 and ${t.faceOutRows} between 1 and 24 and ${t.foldedColumns} between 1 and 48 and ${t.foldedRows} between 1 and 24`,
    ),
  ],
);

/**
 * A group of colorways (0.7.4 spec 12.1): "Linen pant" in navy and sand. A product with no style is a
 * style of one. Migration 0028 writes products' key to this table as ON DELETE SET NULL (style_id).
 */
export const productStyles = pgTable(
  "product_styles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    catalogId: uuid("catalog_id")
      .notNull()
      .references(() => catalogs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // The number the colorways share ("4471"); a colorway's own style_number stays its colour code.
    styleNumber: text("style_number"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("product_styles_catalog_id_unique").on(t.catalogId, t.id),
    uniqueIndex("product_styles_number_unique").on(t.catalogId, sql`lower(${t.styleNumber})`),
    check("product_styles_name_length", sql`char_length(${t.name}) between 1 and 80`),
  ],
);

/**
 * The product catalog. One row per colorway (a style groups them, since 0.7.4).
 *
 * Every product belongs to exactly one catalog (a company's, or a standalone
 * store's own). A store carries it through `store_products`, which holds the
 * per-store status. Deleting a catalog deletes its products with it.
 */
export const products = pgTable(
  "products",
  {
    // `defaultRandom()` makes Postgres generate the id, so the app never has to.
    id: uuid("id").primaryKey().defaultRandom(),
    // Row-level security filters on this (migration 0026).
    catalogId: uuid("catalog_id")
      .notNull()
      .references(() => catalogs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Optional since 0.7.1c; the unique index below ignores nulls.
    styleNumber: text("style_number"),
    brand: text("brand"),
    // Deleting a category deletes its products (DECISIONS 10-04); the key is
    // (catalog_id, category_id) so it can only name a category of this catalog.
    categoryId: uuid("category_id").notNull(),
    color: text("color").notNull(),
    // Null inherits the category's size range (Week 6.5 spec §3.4).
    sizeRange: text("size_range"),
    // A drawing's own colour, #rrggbb; null matches the colour word (spec §3.5, §4.3).
    swatch: text("swatch"),
    texture: productTexture("texture").notNull().default("solid"),
    // Retail price in whole US cents (0.7.7); null means none. Range check below.
    priceCents: integer("price_cents"),
    // The private Blob pathname; served only through /api/images/[productId].
    imagePath: text("image_path"),
    // The style this colorway belongs to, and its place among the style's colour dots (0.7.4).
    styleId: uuid("style_id"),
    colorwayPosition: integer("colorway_position"),
    version: integer("version").notNull().default(1),
    // What text search matches (spec §4.7), kept in step by Postgres itself.
    searchText: text("search_text").generatedAlwaysAs(
      sql`lower(name || ' ' || coalesce(brand, '') || ' ' || coalesce(style_number, '') || ' ' || color)`,
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("products_catalog_id_unique").on(t.catalogId, t.id),
    check("products_brand_length", sql`${t.brand} is null or char_length(btrim(${t.brand})) between 1 and 60`),
    check("products_price_cents_range", sql`${t.priceCents} is null or ${t.priceCents} between 1 and 9999999`),
    check("products_swatch_hex", sql`${t.swatch} ~ '^#[0-9a-f]{6}$'`),
    uniqueIndex("products_style_unique").on(t.catalogId, sql`lower(${t.styleNumber})`),
    index("products_category_idx").on(t.categoryId),
    index("products_search_trgm").using("gin", sql`${t.searchText} gin_trgm_ops`),
    foreignKey({
      name: "products_category_fk",
      columns: [t.catalogId, t.categoryId],
      foreignColumns: [productCategories.catalogId, productCategories.id],
    }).onDelete("cascade"),
    // Migration 0028 writes this as ON DELETE SET NULL (style_id): a bare SET NULL would also null catalog_id.
    foreignKey({
      name: "products_style_fk",
      columns: [t.catalogId, t.styleId],
      foreignColumns: [productStyles.catalogId, productStyles.id],
    }).onDelete("set null"),
    index("products_style_idx").on(t.styleId),
  ],
);

// Types derived from the table above, so the rest of the app stays in sync
// with the schema automatically. Change a column and these change with it.
export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
export type ProductStyle = typeof productStyles.$inferSelect;
