"use server";

// Styles and colorways (0.7.4 spec §12): group, rename, number, order, ungroup, Add colorway. Catalog owner
// only (lib/products/catalog-owner.ts); the catalog comes from the session's store, never the request.
// The writes and their input checks are lib/products/style-handlers.ts, shared with /company/catalog.

import { companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { carryProduct } from "@/lib/products/carry";
import { requireSwitchForAction } from "@/lib/current-member";
import { catalogIdFor } from "@/lib/products/catalog-owner";
import { addColorwayIn, addToStyleIn, colorwayPrefillIn, createStyleIn, removeFromStyleIn, renameStyleIn, reorderColorwaysIn, setStyleNumberIn } from "@/lib/products/style-handlers";
import type { EditReply } from "@/lib/products/style-reply";
import type { ColorwayPrefill } from "@/lib/products/styles-read";

export async function createStyleAction(productId: unknown): Promise<EditReply<{ styleId: string }>> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  return catalogId ? createStyleIn(catalogId, productId) : { status: "forbidden" };
}

export async function addToStyleAction(productId: unknown, styleId: unknown): Promise<EditReply> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  return catalogId ? addToStyleIn(catalogId, productId, styleId) : { status: "forbidden" };
}

export async function removeFromStyleAction(productId: unknown): Promise<EditReply> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  return catalogId ? removeFromStyleIn(catalogId, productId) : { status: "forbidden" };
}

export async function renameStyleAction(styleId: unknown, expectedVersion: unknown, name: unknown): Promise<EditReply> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  return catalogId ? renameStyleIn(catalogId, styleId, expectedVersion, name) : { status: "forbidden" };
}

export async function setStyleNumberAction(styleId: unknown, expectedVersion: unknown, number: unknown): Promise<EditReply> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  return catalogId ? setStyleNumberIn(catalogId, styleId, expectedVersion, number) : { status: "forbidden" };
}

export async function reorderColorwaysAction(styleId: unknown, productIds: unknown): Promise<EditReply> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  return catalogId ? reorderColorwaysIn(catalogId, styleId, productIds) : { status: "forbidden" };
}

export async function colorwayPrefillAction(sourceId: unknown): Promise<EditReply<{ prefill: ColorwayPrefill }>> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  return catalogId ? colorwayPrefillIn(catalogId, sourceId) : { status: "forbidden" };
}

/** A standalone store carries what it makes, as Save does. */
export async function addColorwayAction(sourceId: unknown, raw: unknown): Promise<EditReply<{ id: string; styleId: string }>> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  if (!catalogId) return { status: "forbidden" };
  const { activeStoreId } = check.member;
  return addColorwayIn(catalogId, sourceId, raw, async (id) => {
    if ((await companyOfStoreCatalog(activeStoreId)) === null) await carryProduct(activeStoreId, id);
  });
}
