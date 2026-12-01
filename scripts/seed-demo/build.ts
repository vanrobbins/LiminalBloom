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

import { DEMO_BIN_CODES, DEMO_CATEGORIES, DEMO_PRODUCTS } from "./catalog";
import { demoMap } from "./map";
import { pack, type FaceSlot, type PlaceRequest } from "./packer";

export type DemoPlan = {
  layout: Layout;
  bins: (typeof stockroomBins.$inferInsert)[];
  categories: (typeof productCategories.$inferInsert)[];
  products: (typeof products.$inferInsert & { id: string })[];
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

const ACCEPTS = { wall: ["side_hung", "folded"], rack: ["side_hung"], table: ["folded"], rail: ["side_hung"] } as const;

export function buildDemo(storeId: string, catalogId: string, newId: () => string = randomUUID): DemoPlan {
  const { layout, faceKinds, stockroomZoneId } = demoMap(newId);
  const bins = DEMO_BIN_CODES.map((code) => ({ id: newId(), storeId, code, zoneId: stockroomZoneId }));
  const categories = DEMO_CATEGORIES.map((c) => ({ id: newId(), catalogId, ...c }));
  const categoryOf = new Map(categories.map((c) => [c.name, c]));
  // No images: the app draws every product from its swatch and texture (Week 6.5 spec §4.6).
  const productRows = DEMO_PRODUCTS.map((p) => ({
    id: newId(), catalogId, name: p.name, styleNumber: p.styleNumber, brand: p.brand, categoryId: categoryOf.get(p.category)!.id,
    color: p.color, sizeRange: p.sizeRange, imagePath: null,
    swatch: p.hex.toLowerCase(), texture: textureFor(p.category, p.name),
  }));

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

  return { layout, bins, categories, products: productRows, carried, locations: [...floor, ...binned] };
}

export function demoStatements(storeId: string, catalogId: string, plan: DemoPlan): [BatchItem<"pg">, ...BatchItem<"pg">[]] {
  return [
    // Out with the old: places point at the carried rows with restrict, so they go first; then categories take products
    // (and their carried rows and overrides).
    db.delete(planogramAdjustmentChanges).where(sql`${planogramAdjustmentChanges.storeId} = ${storeId}`),
    db.delete(planogramPlacements).where(sql`${planogramPlacements.storeId} = ${storeId}`),
    db.delete(productLocations).where(sql`${productLocations.storeId} = ${storeId}`),
    db.delete(productCategories).where(sql`${productCategories.catalogId} = ${catalogId}`),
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
    db.insert(products).values(plan.products),
    db.insert(storeProducts).values(plan.carried),
    db.insert(productLocations).values(plan.locations),
  ];
}
