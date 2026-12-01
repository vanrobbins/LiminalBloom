"use server";

// A colorway's sizes (0.7.4 spec §12.1): add, rename, SKU, reorder, delete. Catalog owner only, like styles.

import { z } from "zod";

import { catalogOwner } from "@/lib/products/catalog-owner";
import { fieldErrors } from "@/lib/products/schemas";
import { addSizes, deleteSize, renameSize, reorderSizes, setSizeSku } from "@/lib/products/sizes";
import { toReply, type EditReply } from "@/lib/products/style-reply";
import { sizeLabel, sizeSku, sizesInput } from "@/lib/products/style-schemas";

const uuid = z.uuid();
const miss = { status: "not-found" } as const;
const reload = "Couldn't save. Reload and try again.";

export async function addSizesAction(productId: unknown, sizes: unknown): Promise<EditReply<{ ids: string[] }>> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  const parsed = z.object({ productId: uuid, sizes: sizesInput }).safeParse({ productId, sizes });
  if (!parsed.success) return { status: "invalid", field: "size", message: parsed.error.issues[0]?.message ?? "Couldn't add the sizes." };
  return toReply(await addSizes(owner.catalogId, parsed.data.productId, parsed.data.sizes));
}

export async function renameSizeAction(sizeId: unknown, label: unknown): Promise<EditReply> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  const parsed = z.object({ id: uuid, label: sizeLabel }).safeParse({ id: sizeId, label });
  if (!parsed.success) return { status: "invalid", field: "label", message: fieldErrors(parsed.error).label ?? reload };
  return toReply(await renameSize(owner.catalogId, parsed.data.id, parsed.data.label));
}

export async function setSizeSkuAction(sizeId: unknown, sku: unknown): Promise<EditReply> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  const parsed = z.object({ id: uuid, sku: sizeSku }).safeParse({ id: sizeId, sku });
  if (!parsed.success) return { status: "invalid", field: "sku", message: fieldErrors(parsed.error).sku ?? reload };
  return toReply(await setSizeSku(owner.catalogId, parsed.data.id, parsed.data.sku));
}

/** The colorway's sizes, first to last: exactly its own. */
export async function reorderSizesAction(productId: unknown, sizeIds: unknown): Promise<EditReply> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  const parsed = z.object({ productId: uuid, ids: z.array(uuid).min(1).max(100) }).safeParse({ productId, ids: sizeIds });
  if (!parsed.success) return miss;
  return toReply(await reorderSizes(owner.catalogId, parsed.data.productId, parsed.data.ids));
}

/** Refused with a message while the size has stock history. */
export async function deleteSizeAction(sizeId: unknown): Promise<EditReply> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  if (!uuid.safeParse(sizeId).success) return miss;
  return toReply(await deleteSize(owner.catalogId, sizeId as string));
}
