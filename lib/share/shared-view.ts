// What a public link shows (spec 0.7.6 §4.3 steps 3 and 4): the planogram's latest published version with its
// published Quick Adjust applied, read as the link's store with no member. The result is an ALLOWLIST built field by
// field, never a spread of a loader's row, so a field added to a loader or to ProductLook cannot reach a stranger by
// accident (shared-view.test.ts pins every key). No stock, price, brand, people, or store/company ids.

import "server-only";

import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { planograms, planogramVersions } from "@/db/schema";
import { withStore } from "@/lib/db/with-store";
import { loadLayout } from "@/lib/layout/load";
import type { FaceSide, FixtureType, Side } from "@/lib/layout/types";
import { adjustedFloor } from "@/lib/planograms/adjust";
import { adjustmentQueries, toAdjustments } from "@/lib/planograms/adjust-queries";
import { planogramScope } from "@/lib/planograms/faces";
import { productLooks } from "@/lib/planograms/product-looks";
import { parseSnapshot } from "@/lib/planograms/snapshot";
import { tableFaceIds, tableFaceQuery } from "@/lib/planograms/table-faces";
import type { PlanogramFace, PlanogramScope, ProductLook, SnapshotEntry } from "@/lib/planograms/types";
import type { Presentation } from "@/lib/products/footprint";
import type { Texture } from "@/lib/products/schemas";

import type { LookedLink } from "./lookup";

/** A look as a stranger sees it: the drawing's inputs, and the sold-out mark (the only status that crosses). */
export type SharedLook = { imageKey: string | null; categoryName: string; swatch?: string | null; texture?: Texture; colorWord?: string; status?: "sold_out" };

export type SharedFace = {
  faceId: string;
  fixtureId: string;
  fixtureName: string;
  fixtureType: FixtureType;
  side: FaceSide;
  setSide: Side | null;
  label: string;
  corner?: boolean;
  back?: boolean;
  columns: number;
  rows: number;
  fixtureHeight?: number | null;
};

export type SharedEntry = {
  faceId: string;
  faceLabel: string;
  side: FaceSide;
  fixtureId: string;
  fixtureName: string;
  productId: string;
  productName: string;
  styleNumber: string | null;
  presentation: Presentation;
  col: number;
  row: number;
  colSpan: number;
  rowSpan: number;
  pieceCount: number;
  depth: number;
};

export type SharedPlanogram = {
  storeName: string;
  fixtureName: string;
  zoneName: string | null;
  version: number;
  /** ISO text. */
  publishedAt: string;
  /** ISO text: when the published Quick Adjust applied here was published; null when none. */
  adjustedAt: string | null;
  scope: { fixtureId: string; fixtureName: string; isSet: boolean; isRun?: boolean; faces: SharedFace[] };
  entries: SharedEntry[];
  looks: Record<string, SharedLook>;
};

const face = (f: PlanogramFace): SharedFace => ({
  faceId: f.faceId,
  fixtureId: f.fixtureId,
  fixtureName: f.fixtureName,
  fixtureType: f.fixtureType,
  side: f.side,
  setSide: f.setSide,
  label: f.label,
  ...(f.corner ? { corner: true } : {}),
  ...(f.back ? { back: true } : {}),
  columns: f.columns,
  rows: f.rows,
  ...(f.fixtureHeight !== undefined ? { fixtureHeight: f.fixtureHeight } : {}),
});

const entry = (e: SnapshotEntry): SharedEntry => ({
  faceId: e.faceId,
  faceLabel: e.faceLabel,
  side: e.side,
  fixtureId: e.fixtureId,
  fixtureName: e.fixtureName,
  productId: e.productId,
  productName: e.productName,
  styleNumber: e.styleNumber,
  presentation: e.presentation,
  col: e.col,
  row: e.row,
  colSpan: e.colSpan,
  rowSpan: e.rowSpan,
  pieceCount: e.pieceCount,
  depth: e.depth ?? 0,
});

const look = (l: ProductLook): SharedLook => ({
  imageKey: l.imageKey,
  categoryName: l.categoryName,
  ...(l.swatch !== undefined ? { swatch: l.swatch } : {}),
  ...(l.texture !== undefined ? { texture: l.texture } : {}),
  ...(l.colorWord !== undefined ? { colorWord: l.colorWord } : {}),
  ...(l.status === "sold_out" ? { status: "sold_out" as const } : {}),
});

const scopeOf = (s: PlanogramScope): SharedPlanogram["scope"] => ({
  fixtureId: s.fixtureId,
  fixtureName: s.fixtureName,
  isSet: s.isSet,
  ...(s.isRun ? { isRun: true } : {}),
  faces: s.faces.map(face),
});

/** Pure: the allowlist, field by field. Whatever else the inputs carry stops here. */
export function assemble(i: {
  storeName: string;
  zoneName: string | null;
  scope: PlanogramScope;
  version: number;
  publishedAt: Date;
  adjustedAt: Date | null;
  floor: readonly SnapshotEntry[];
  looks: Record<string, ProductLook>;
}): SharedPlanogram {
  return {
    storeName: i.storeName,
    fixtureName: i.scope.fixtureName,
    zoneName: i.zoneName,
    version: i.version,
    publishedAt: i.publishedAt.toISOString(),
    adjustedAt: i.adjustedAt?.toISOString() ?? null,
    scope: scopeOf(i.scope),
    entries: i.floor.map(entry),
    looks: Object.fromEntries(Object.entries(i.looks).map(([id, l]) => [id, look(l)])),
  };
}

/** The published version row and its published Quick Adjust: the one batch both reads below start from. */
async function readPublished(storeId: string, planogramId: string) {
  const [rows, tableRows, adjustmentRows, changeRows] = await withStore(storeId, [
    db
      .select({ fixtureId: planograms.fixtureId, number: planogramVersions.number, publishedAt: planogramVersions.publishedAt, placements: planogramVersions.placements })
      .from(planograms)
      .innerJoin(planogramVersions, and(eq(planogramVersions.storeId, planograms.storeId), eq(planogramVersions.planogramId, planograms.id), eq(planogramVersions.number, planograms.publishedVersion)))
      .where(and(eq(planograms.storeId, storeId), eq(planograms.id, planogramId))),
    tableFaceQuery(storeId),
    ...adjustmentQueries(storeId, planogramId),
  ] as const);
  const row = rows[0];
  if (!row) return null;
  const latest = { number: row.number, placements: parseSnapshot(row.placements, tableFaceIds(tableRows)) };
  const published = toAdjustments(adjustmentRows, changeRows).published;
  return { row, published, floor: adjustedFloor(latest, published?.changes ?? null) };
}

/**
 * The product ids on this planogram's floor, for the image route: the published version's placements and its
 * published Quick Adjust only. No layout, looks or store name (an image hit must stay cheap). Null when there is
 * no published version.
 */
export async function sharedFloorProductIds(link: Pick<LookedLink, "storeId" | "planogramId">): Promise<string[] | null> {
  const read = await readPublished(link.storeId, link.planogramId);
  return read && [...new Set(read.floor.map((e) => e.productId))];
}

/** Null when the planogram has no published version, or its fixture is gone from the map. */
export async function sharedPlanogram(link: Pick<LookedLink, "storeId" | "planogramId">): Promise<SharedPlanogram | null> {
  const { storeId, planogramId } = link;
  const read = await readPublished(storeId, planogramId);
  if (!read) return null;
  const { row, published, floor } = read;

  const layout = await loadLayout(storeId);
  const scope = planogramScope(layout, row.fixtureId);
  if (!scope) return null;

  const looks = await productLooks(storeId, floor.map((e) => e.productId));
  const [store] = await db.select({ name: organization.name }).from(organization).where(eq(organization.id, storeId));
  const zoneId = layout.fixtures.find((f) => f.id === row.fixtureId)?.zoneId ?? null;

  return assemble({
    storeName: store?.name ?? "",
    zoneName: layout.zones.find((z) => z.id === zoneId)?.name ?? null,
    scope,
    version: row.number,
    publishedAt: row.publishedAt,
    adjustedAt: published?.changes.length ? published.publishedAt : null,
    floor,
    looks,
  });
}

/** The products this planogram shows: the only ones its link may serve an image for (P3). */
export const sharedProductIds = (view: Pick<SharedPlanogram, "entries">): string[] => [...new Set(view.entries.map((e) => e.productId))];
