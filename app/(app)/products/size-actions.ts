"use server";

// A colorway's sizes (0.7.4 spec §12.1): add, rename, SKU, reorder, delete. Catalog owner only, like styles.

import { requireSwitchForAction } from "@/lib/current-member";
import { catalogIdFor } from "@/lib/products/catalog-owner";
import { addSizesIn, deleteSizeIn, renameSizeIn, reorderSizesIn, setSizeSkuIn } from "@/lib/products/style-handlers";
import type { EditReply } from "@/lib/products/style-reply";

export async function addSizesAction(productId: unknown, sizes: unknown): Promise<EditReply<{ ids: string[] }>> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  return catalogId ? addSizesIn(catalogId, productId, sizes) : { status: "forbidden" };
}

export async function renameSizeAction(sizeId: unknown, label: unknown): Promise<EditReply> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  return catalogId ? renameSizeIn(catalogId, sizeId, label) : { status: "forbidden" };
}

export async function setSizeSkuAction(sizeId: unknown, sku: unknown): Promise<EditReply> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  return catalogId ? setSizeSkuIn(catalogId, sizeId, sku) : { status: "forbidden" };
}

export async function reorderSizesAction(productId: unknown, sizeIds: unknown): Promise<EditReply> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  return catalogId ? reorderSizesIn(catalogId, productId, sizeIds) : { status: "forbidden" };
}

/** Refused with a message while the size has stock history. */
export async function deleteSizeAction(sizeId: unknown): Promise<EditReply> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdFor(check.member);
  return catalogId ? deleteSizeIn(catalogId, sizeId) : { status: "forbidden" };
}
