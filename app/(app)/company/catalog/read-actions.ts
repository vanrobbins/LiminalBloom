"use server";

// /company/catalog's reads (0.7.3 spec §4.2): any company person may search the catalog and see a product's
// assignments. The catalog comes from the company guard, never the request; a regional manager's counts are out of
// their own region's stores. Input is parsed here.

import { z } from "zod";

import { assignmentsFor, type AssignmentRow } from "@/lib/catalog/assign";
import { requireCatalogReader } from "@/lib/catalog/company-guard";
import { searchCatalog, type CatalogPage } from "@/lib/catalog/queries";
import { searchInput } from "@/lib/products/schemas";

const uuid = z.uuid();

/** Null when the input doesn't parse: the screen keeps what it shows. */
export async function searchCatalogAction(raw: unknown): Promise<CatalogPage | null> {
  const { catalogId, regionId } = await requireCatalogReader();
  const parsed = searchInput.safeParse(raw);
  return parsed.success ? searchCatalog(catalogId, parsed.data, regionId) : null;
}

/** A product's assignments, for its sheet. */
export async function assignmentsOfAction(productId: string): Promise<{ status: "ok"; rows: Pick<AssignmentRow, "kind" | "regionId" | "regionName" | "volumeName">[] } | { status: "not-found" }> {
  const { catalogId } = await requireCatalogReader();
  if (!uuid.safeParse(productId).success) return { status: "not-found" };
  const rows = await assignmentsFor(catalogId, productId);
  return { status: "ok", rows: rows.map(({ kind, regionId, regionName, volumeName }) => ({ kind, regionId, regionName, volumeName })) };
}
