// Quick Adjust reads (0.7.0.9 spec §6.3, §6.4), each in a store-scoped batch with explicit store filters;
// row-level security hides other stores even if one were missing.

import "server-only";

import { and, asc, eq, inArray, ne } from "drizzle-orm";

import { db } from "@/db";
import { fixtures, frameRuns, planogramAdjustmentChanges as changes, planogramAdjustments as adjustments, planograms, productCategories, products, storeProducts } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { frameRunJoin, planogramNameSql } from "@/lib/layout/run-names-sql";

import type { AdjustChange, AdjustmentState, Adjustments, ChangeRow } from "./adjust";
import type { Candidate } from "./adjust-suggest";
import { productFits } from "./draft-sources";

/** The two reads, for a caller that batches them with its own (loadPlanogram, floorPlanograms); with no planogram, every planogram's in the store. */
export function adjustmentQueries(storeId: string, planogramId?: string) {
  return [
    db
      .select({
        id: adjustments.id,
        planogramId: adjustments.planogramId,
        state: adjustments.state,
        basedOnVersion: adjustments.basedOnVersion,
        version: adjustments.version,
        createdByName: adjustments.createdByName,
        createdAt: adjustments.createdAt,
        publishedAt: adjustments.publishedAt,
        publishedByName: adjustments.publishedByName,
        floorSetAt: adjustments.floorSetAt,
        floorSetByName: adjustments.floorSetByName,
      })
      .from(adjustments)
      .where(and(eq(adjustments.storeId, storeId), planogramId ? eq(adjustments.planogramId, planogramId) : undefined, ne(adjustments.state, "ended"))),
    db
      .select({
        id: changes.id,
        adjustmentId: changes.adjustmentId,
        version: changes.version,
        kind: changes.kind,
        faceId: changes.faceId,
        targetProductId: changes.targetProductId,
        presentation: changes.presentation,
        col: changes.col,
        row: changes.row,
        colSpan: changes.colSpan,
        rowSpan: changes.rowSpan,
        depth: changes.depth,
        pieceCount: changes.pieceCount,
        replacementProductId: changes.replacementProductId,
        replacementColSpan: changes.replacementColSpan,
        replacementRowSpan: changes.replacementRowSpan,
        replacementName: products.name,
        replacementStyle: products.styleNumber,
        replacementBrand: products.brand,
        replacementColor: products.color,
      })
      .from(changes)
      .innerJoin(adjustments, and(eq(adjustments.storeId, changes.storeId), eq(adjustments.id, changes.adjustmentId)))
      .leftJoin(products, eq(products.id, changes.replacementProductId))
      .where(and(eq(changes.storeId, storeId), planogramId ? eq(adjustments.planogramId, planogramId) : undefined, ne(adjustments.state, "ended")))
      .orderBy(asc(changes.createdAt), asc(changes.id)),
  ] as const;
}

export type AdjustmentRow = Awaited<ReturnType<ReturnType<typeof adjustmentQueries>[0]["execute"]>>[number];
export type ChangeQueryRow = Awaited<ReturnType<ReturnType<typeof adjustmentQueries>[1]["execute"]>>[number];

function toChange(r: ChangeQueryRow): ChangeRow {
  const target = { faceId: r.faceId, productId: r.targetProductId, presentation: r.presentation, col: r.col, row: r.row, colSpan: r.colSpan, rowSpan: r.rowSpan, depth: r.depth };
  const base = { id: r.id, version: r.version };
  if (r.kind === "replace" && r.replacementProductId && r.replacementColSpan && r.replacementRowSpan) {
    const replacement = { productId: r.replacementProductId, productName: r.replacementName ?? "", styleNumber: r.replacementStyle, brand: r.replacementBrand, color: r.replacementColor ?? undefined, colSpan: r.replacementColSpan, rowSpan: r.replacementRowSpan };
    return { ...base, kind: "replace", target, replacement, pieceCount: r.pieceCount } satisfies AdjustChange & typeof base;
  }
  return { ...base, kind: "empty", target };
}

export function toAdjustments(adjustmentRows: readonly AdjustmentRow[], changeRows: readonly ChangeQueryRow[]): Adjustments {
  const build = (r: AdjustmentRow): AdjustmentState => ({
    id: r.id,
    planogramId: r.planogramId,
    state: r.state === "published" ? "published" : "draft",
    basedOnVersion: r.basedOnVersion,
    version: r.version,
    createdByName: r.createdByName,
    createdAt: r.createdAt,
    publishedAt: r.publishedAt,
    publishedByName: r.publishedByName,
    floorSetAt: r.floorSetAt,
    floorSetByName: r.floorSetByName,
    changes: changeRows.filter((c) => c.adjustmentId === r.id).map(toChange),
  });
  const rows = adjustmentRows.map(build);
  return { draft: rows.find((a) => a.state === "draft") ?? null, published: rows.find((a) => a.state === "published") ?? null };
}

export const NO_ADJUSTMENTS: Adjustments = { draft: null, published: null };

/** One planogram's adjustments out of a store-wide read (floorPlanograms). */
export const adjustmentsOf = (planogramId: string, adjustmentRows: readonly AdjustmentRow[], changeRows: readonly ChangeQueryRow[]): Adjustments =>
  toAdjustments(adjustmentRows.filter((a) => a.planogramId === planogramId), changeRows);

export async function loadAdjustments(storeId: string, planogramId: string): Promise<Adjustments> {
  const [adjustmentRows, changeRows] = await withStore(storeId, adjustmentQueries(storeId, planogramId));
  return toAdjustments(adjustmentRows, changeRows);
}

export type AdjustedOff = { fixtureId: string; fixtureName: string };

/** Where a published Quick Adjust took these products off the floor, by product: the planogram's fixture, for the location sheet. */
export async function adjustedOffFor(storeId: string, productIds: readonly string[]): Promise<Map<string, AdjustedOff[]>> {
  const out = new Map<string, AdjustedOff[]>();
  if (productIds.length === 0) return out;
  const [rows] = await withStore(storeId, [
    db
      .selectDistinct({ productId: changes.targetProductId, fixtureId: planograms.fixtureId, fixtureName: planogramNameSql })
      .from(changes)
      .innerJoin(adjustments, and(eq(adjustments.storeId, changes.storeId), eq(adjustments.id, changes.adjustmentId)))
      .innerJoin(planograms, and(eq(planograms.storeId, adjustments.storeId), eq(planograms.id, adjustments.planogramId)))
      .innerJoin(fixtures, and(eq(fixtures.storeId, planograms.storeId), eq(fixtures.id, planograms.fixtureId)))
      .leftJoin(frameRuns, frameRunJoin)
      .where(and(eq(changes.storeId, storeId), inArray(changes.targetProductId, [...productIds]), eq(adjustments.state, "published")))
      .orderBy(asc(planogramNameSql), asc(planograms.fixtureId)),
  ] as const);
  for (const { productId, ...place } of rows) out.set(productId, [...(out.get(productId) ?? []), place]);
  return out;
}

export async function adjustedOff(storeId: string, productId: string): Promise<AdjustedOff[]> {
  return (await adjustedOffFor(storeId, [productId])).get(productId) ?? [];
}

/** Products with their footprints and status (a sold out one is not eligible; the caller decides); `categoryId` narrows to one category, `ids` to these. */
export async function loadCandidates(storeId: string, where: { categoryId?: string; ids?: readonly string[] }): Promise<Candidate[]> {
  const [rows] = await withStore(storeId, [
    db
      .select({ id: products.id, categoryId: products.categoryId, color: products.color, swatch: products.swatch, status: storeProducts.status })
      .from(products)
      .innerJoin(storeProducts, and(eq(storeProducts.productId, products.id), eq(storeProducts.storeId, storeId)))
      .innerJoin(productCategories, eq(productCategories.id, products.categoryId))
      .where(
        and(
          where.categoryId ? eq(products.categoryId, where.categoryId) : undefined,
          where.ids ? inArray(products.id, [...where.ids]) : undefined,
        ),
      ),
  ] as const);
  const fits = await productFits(storeId, rows.map((r) => r.id));
  return rows.flatMap(({ id, ...look }) => {
    const fit = fits.get(id);
    return fit ? [{ ...fit, ...look }] : [];
  });
}

/** The look of one product (the tile being replaced): its category, colour, swatch and style. */
export async function productLook(storeId: string, productId: string): Promise<{ categoryId: string; color: string; swatch: string | null; styleId: string | null } | null> {
  const [rows] = await withStore(storeId, [
    db.select({ categoryId: products.categoryId, color: products.color, swatch: products.swatch, styleId: products.styleId }).from(products)
      .innerJoin(storeProducts, and(eq(storeProducts.productId, products.id), eq(storeProducts.storeId, storeId)))
      .where(eq(products.id, productId)),
  ] as const);
  return rows[0] ?? null;
}
