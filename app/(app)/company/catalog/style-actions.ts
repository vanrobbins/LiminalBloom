"use server";

// /company/catalog's style, colorway and size edits (0.7.4 spec §12.2): `company.catalog`, as its product edits are. The
// catalog comes from the company guard, never the request; the writes are the store screens' (lib/products/style-handlers.ts).

import { requireCompanyForAction } from "@/lib/companies/guard";
import { catalogIdForCompany } from "@/lib/db/with-catalog";
import {
  addColorwayIn,
  addSizesIn,
  addToStyleIn,
  colorwayPrefillIn,
  createStyleIn,
  deleteSizeIn,
  removeFromStyleIn,
  renameSizeIn,
  reorderSizesIn,
  setSizeSkuIn,
} from "@/lib/products/style-handlers";
import type { EditReply } from "@/lib/products/style-reply";
import type { ColorwayPrefill } from "@/lib/products/styles-read";

const forbidden = { status: "forbidden" } as const;

export async function createCatalogStyle(productId: unknown): Promise<EditReply<{ styleId: string }>> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return forbidden;
  return createStyleIn(await catalogIdForCompany(check.person.company.id), productId);
}

export async function addToCatalogStyle(productId: unknown, styleId: unknown): Promise<EditReply> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return forbidden;
  return addToStyleIn(await catalogIdForCompany(check.person.company.id), productId, styleId);
}

export async function removeFromCatalogStyle(productId: unknown): Promise<EditReply> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return forbidden;
  return removeFromStyleIn(await catalogIdForCompany(check.person.company.id), productId);
}

export async function catalogColorwayPrefill(sourceId: unknown): Promise<EditReply<{ prefill: ColorwayPrefill }>> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return forbidden;
  return colorwayPrefillIn(await catalogIdForCompany(check.person.company.id), sourceId);
}

/** A company's stores choose what they carry, so the new colorway is not carried anywhere yet. */
export async function addCatalogColorway(sourceId: unknown, raw: unknown): Promise<EditReply<{ id: string; styleId: string }>> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return forbidden;
  return addColorwayIn(await catalogIdForCompany(check.person.company.id), sourceId, raw);
}

export async function addCatalogSizes(productId: unknown, sizes: unknown): Promise<EditReply<{ ids: string[] }>> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return forbidden;
  return addSizesIn(await catalogIdForCompany(check.person.company.id), productId, sizes);
}

export async function renameCatalogSize(sizeId: unknown, label: unknown): Promise<EditReply> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return forbidden;
  return renameSizeIn(await catalogIdForCompany(check.person.company.id), sizeId, label);
}

export async function setCatalogSizeSku(sizeId: unknown, sku: unknown): Promise<EditReply> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return forbidden;
  return setSizeSkuIn(await catalogIdForCompany(check.person.company.id), sizeId, sku);
}

export async function reorderCatalogSizes(productId: unknown, sizeIds: unknown): Promise<EditReply> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return forbidden;
  return reorderSizesIn(await catalogIdForCompany(check.person.company.id), productId, sizeIds);
}

export async function deleteCatalogSize(sizeId: unknown): Promise<EditReply> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return forbidden;
  return deleteSizeIn(await catalogIdForCompany(check.person.company.id), sizeId);
}
