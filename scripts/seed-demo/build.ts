// Turns the catalog and the floor into rows (spec §6.3), and the rows into one
// batch that replaces the demo store's contents. Pure apart from the batch, so
// the tests check the whole store before anything is written.

import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import { db } from "@/db";
import {
  entrances,
  fixtures,
  frameRuns,
  planogramAdjustmentChanges,
  planogramPlacements,
  productCategories,
  productLocations,
  productSizes,
  productStyles,
  products,
  stockroomBins,
  storeLayouts,
  storeProducts,
  zones,
} from "@/db/schema";
import { diff } from "@/lib/layout/diff";
import { EMPTY_LAYOUT, type Layout } from "@/lib/layout/types";
import { writeStatements } from "@/lib/layout/write";
import { categoryFootprint, type Presentation } from "@/lib/products/footprint";
import type { Texture } from "@/lib/products/schemas";

import { DEMO_BIN_CODES, DEMO_CATEGORIES, DEMO_PRODUCTS, DEMO_SIZED } from "./catalog";
import { demoMap } from "./map";
import { pack, type FaceSlot, type PlaceRequest } from "./packer";

export type DemoPlan = {
  layout: Layout;
  bins: (typeof stockroomBins.$inferInsert)[];
  categories: (typeof productCategories.$inferInsert)[];
  /** Colorways that share a name are one style (0.7.4): two Everyday Crew Tees, two Cloud Crew Sweaters, two Straight Jeans. */
  styles: (typeof productStyles.$inferInsert & { id: string })[];
  products: (typeof products.$inferInsert & { id: string })[];
  sizes: (typeof productSizes.$inferInsert & { id: string })[];
  /** The demo store carries every product, each in its own status (the status is a store's, not the catalog's). */
  carried: (typeof storeProducts.$inferInsert)[];
  locations: (typeof productLocations.$inferInsert & { id: string })[];
};

/**
 * The demo's textures (Week 6.5 spec §4.6): denim and knits by category, and a
 * few by name for variety. Everything else is solid.
 */
export function textureFor(category: string, name: string): Texture {
  if (/ringer|stripe/i.test(name)) return "stripes";
  if (/waffle|plaid|check|flannel/i.test(name)) return "check";
  if (/smocked|dot/i.test(name)) return "dots";
  if (/ribbed/i.test(name)) return "rib";
  if (category === "Denim") return "denim";
  if (category === "Knits") return "rib";
  return "solid";
}

// Retail prices in whole dollars by category (0.7.7); about one product in seven has none, so "N of M priced" shows.
const DEMO_PRICE_DOLLARS: Record<string, number> = { Tees: 38, Knits: 88, Denim: 118, Pants: 98, Dresses: 128, Outerwear: 198, Accessories: 28 };
const demoPriceCents = (category: string, index: number): number | null =>
  index % 7 === 6 ? null : (DEMO_PRICE_DOLLARS[category] ?? 48) * 100 + (index % 3) * 500;

const ACCEPTS = { wall: ["side_hung", "folded"], rack: ["side_hung"], table: ["folded"], rail: ["side_hung"] } as const;

export function buildDemo(storeId: string, catalogId: string, newId: () => string = randomUUID): DemoPlan {
  const { layout, faceKinds, stockroomZoneId } = demoMap(newId);
  const bins = DEMO_BIN_CODES.map((code) => ({ id: newId(), storeId, code, zoneId: stockroomZoneId }));
  const categories = DEMO_CATEGORIES.map((c) => ({ id: newId(), catalogId, ...c }));
  const categoryOf = new Map(categories.map((c) => [c.name, c]));
  // No images: the app draws every product from its swatch and texture (Week 6.5 spec §4.6).
  const names = DEMO_PRODUCTS.map((p) => p.name);
  const styles = [...new Set(names.filter((name, i) => names.indexOf(name) !== i))].map((name) => ({ id: newId(), catalogId, name }));
  const styleOf = new Map(styles.map((s) => [s.name, s.id]));
  const colorwaysSeen = new Map<string, number>();
  const productRows = DEMO_PRODUCTS.map((p, index) => {
    const styleId = styleOf.get(p.name) ?? null;
    const colorwayPosition = styleId ? (colorwaysSeen.set(p.name, (colorwaysSeen.get(p.name) ?? -1) + 1), colorwaysSeen.get(p.name)!) : null;
    return {
      id: newId(), catalogId, name: p.name, styleNumber: p.styleNumber, brand: p.brand, categoryId: categoryOf.get(p.category)!.id,
      color: p.color, sizeRange: p.sizeRange, imagePath: null,
      swatch: p.hex.toLowerCase(), texture: textureFor(p.category, p.name), styleId, colorwayPosition,
      priceCents: demoPriceCents(p.category, index),
    };
  });
  // The sized pant: one row per size, each with its own SKU for the weekly log to match.
  const sizes = DEMO_SIZED.flatMap(({ styleNumber, labels }) => {
    const productId = productRows[DEMO_PRODUCTS.findIndex((p) => p.styleNumber === styleNumber)].id;
    return labels.map((label, position) => ({ id: newId(), catalogId, productId, label, sku: `${styleNumber}-${label}`, position }));
  });

  const carried = DEMO_PRODUCTS.map((p, i) => ({ storeId, catalogId, productId: productRows[i].id, status: p.status }));

  // Floor first, in catalog order; then bins round-robin.
  const requests: PlaceRequest[] = DEMO_PRODUCTS.flatMap((p, i) => {
    const wanted: Presentation[] = p.plan === "HF" ? ["side_hung", "folded"] : p.plan === "H" || p.plan === "HB" ? ["side_hung"] : p.plan === "F" ? ["folded"] : [];
    const category = categoryOf.get(p.category)!;
    return wanted.map((presentation) => ({ productId: productRows[i].id, presentation, ...categoryFootprint(category, presentation) }));
  });
  const slots: FaceSlot[] = layout.faces.map((f) => ({ faceId: f.id, grid: { columns: f.columns, rows: f.rows }, accepts: ACCEPTS[faceKinds.get(f.id)!], rail: faceKinds.get(f.id) === "rail" }));
  const { placed } = pack(slots, requests);
  const floor = placed.map((p) => ({
    id: newId(), storeId, productId: p.productId, presentation: p.presentation,
    faceId: p.faceId, col: p.col, row: p.row, colSpan: p.columns, rowSpan: p.rows,
  }));
  let nextBin = 0;
  const binned = DEMO_PRODUCTS.flatMap((p, i) =>
    p.plan === "B" || p.plan === "HB"
      ? [{ id: newId(), storeId, productId: productRows[i].id, presentation: "folded" as const, binId: bins[nextBin++ % bins.length].id }]
      : [],
  );

  return { layout, bins, categories, styles, products: productRows, sizes, carried, locations: [...floor, ...binned] };
}

export function demoStatements(storeId: string, catalogId: string, plan: DemoPlan): [BatchItem<"pg">, ...BatchItem<"pg">[]] {
  return [
    // Out with the old: places point at the carried rows with restrict, so they go first; then categories take products
    // (and their carried rows and overrides).
    db.delete(planogramAdjustmentChanges).where(sql`${planogramAdjustmentChanges.storeId} = ${storeId}`),
    db.delete(planogramPlacements).where(sql`${planogramPlacements.storeId} = ${storeId}`),
    db.delete(productLocations).where(sql`${productLocations.storeId} = ${storeId}`),
    db.delete(productCategories).where(sql`${productCategories.catalogId} = ${catalogId}`),
    // Categories took the products (and their sizes); the styles stay until dropped here.
    db.delete(productStyles).where(sql`${productStyles.catalogId} = ${catalogId}`),
    db.delete(stockroomBins).where(sql`${stockroomBins.storeId} = ${storeId}`),
    // Fixtures take their faces and table sets; then the rest of the map.
    db.delete(fixtures).where(sql`${fixtures.storeId} = ${storeId}`),
    db.delete(frameRuns).where(sql`${frameRuns.storeId} = ${storeId}`),
    db.delete(zones).where(sql`${zones.storeId} = ${storeId}`),
    db.delete(entrances).where(sql`${entrances.storeId} = ${storeId}`),
    db.delete(storeLayouts).where(sql`${storeLayouts.storeId} = ${storeId}`),
    // In with the new, through the editor's own write order.
    ...writeStatements(storeId, diff(EMPTY_LAYOUT, plan.layout), EMPTY_LAYOUT),
    db.insert(stockroomBins).values(plan.bins),
    db.insert(productCategories).values(plan.categories),
    db.insert(productStyles).values(plan.styles),
    db.insert(products).values(plan.products),
    db.insert(productSizes).values(plan.sizes),
    db.insert(storeProducts).values(plan.carried),
    db.insert(productLocations).values(plan.locations),
  ];
}
