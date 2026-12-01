// The style, colorway and size writes once the guard has named the catalog (0.7.4 spec §12). The store's actions
// (app/(app)/products/style-actions.ts, size-actions.ts) and /company/catalog's (company/catalog/style-actions.ts)
// each guard their own way and then call these with the catalog id they resolved; input is parsed here.

import "server-only";

import { z } from "zod";

import { fieldErrors, productInput } from "./schemas";
import { addSizes, deleteSize, renameSize, reorderSizes, setSizeSku } from "./sizes";
import { toReply, type EditReply } from "./style-reply";
import { sizeLabel, sizeSku, sizesInput, styleName, styleNumber, version } from "./style-schemas";
import { addColorway, addToStyle, createStyle, removeFromStyle, renameStyle, reorderColorways, setStyleNumber } from "./styles";
import { colorwayPrefill, type ColorwayPrefill } from "./styles-read";

const uuid = z.uuid();
const miss = { status: "not-found" } as const;
const reload = "Couldn't save. Reload and try again.";

export async function createStyleIn(catalogId: string, productId: unknown): Promise<EditReply<{ styleId: string }>> {
  if (!uuid.safeParse(productId).success) return miss;
  return toReply(await createStyle(catalogId, productId as string));
}

export async function addToStyleIn(catalogId: string, productId: unknown, styleId: unknown): Promise<EditReply> {
  if (!uuid.safeParse(productId).success || !uuid.safeParse(styleId).success) return miss;
  return toReply(await addToStyle(catalogId, productId as string, styleId as string));
}

export async function removeFromStyleIn(catalogId: string, productId: unknown): Promise<EditReply> {
  if (!uuid.safeParse(productId).success) return miss;
  return toReply(await removeFromStyle(catalogId, productId as string));
}

export async function renameStyleIn(catalogId: string, styleId: unknown, expectedVersion: unknown, name: unknown): Promise<EditReply> {
  const parsed = z.object({ id: uuid, version, name: styleName }).safeParse({ id: styleId, version: expectedVersion, name });
  if (!parsed.success) return { status: "invalid", field: "name", message: fieldErrors(parsed.error).name ?? reload };
  return toReply(await renameStyle(catalogId, parsed.data.id, parsed.data.version, parsed.data.name));
}

export async function setStyleNumberIn(catalogId: string, styleId: unknown, expectedVersion: unknown, number: unknown): Promise<EditReply> {
  const parsed = z.object({ id: uuid, version, number: styleNumber }).safeParse({ id: styleId, version: expectedVersion, number });
  if (!parsed.success) return { status: "invalid", field: "styleNumber", message: fieldErrors(parsed.error).number ?? reload };
  return toReply(await setStyleNumber(catalogId, parsed.data.id, parsed.data.version, parsed.data.number));
}

/** The colorways of a style, first to last: exactly the style's own, no more and no fewer. */
export async function reorderColorwaysIn(catalogId: string, styleId: unknown, productIds: unknown): Promise<EditReply> {
  const parsed = z.object({ styleId: uuid, ids: z.array(uuid).min(1).max(200) }).safeParse({ styleId, ids: productIds });
  if (!parsed.success) return miss;
  return toReply(await reorderColorways(catalogId, parsed.data.styleId, parsed.data.ids));
}

/** What the Add colorway form starts from. */
export async function colorwayPrefillIn(catalogId: string, sourceId: unknown): Promise<EditReply<{ prefill: ColorwayPrefill }>> {
  if (!uuid.safeParse(sourceId).success) return miss;
  const prefill = await colorwayPrefill(catalogId, sourceId as string);
  return prefill ? { status: "saved", prefill } : miss;
}

/** Saves the filled-in form as a new colorway of the source's style; `onSaved` runs with the new id (a standalone store carries what it makes). */
export async function addColorwayIn(catalogId: string, sourceId: unknown, raw: unknown, onSaved?: (id: string) => Promise<void>): Promise<EditReply<{ id: string; styleId: string }>> {
  if (!uuid.safeParse(sourceId).success) return miss;
  const parsed = productInput.safeParse(raw);
  if (!parsed.success) {
    const [field, message] = Object.entries(fieldErrors(parsed.error))[0];
    return { status: "invalid", field, message };
  }
  const outcome = await addColorway(catalogId, sourceId as string, parsed.data);
  if (outcome.status === "saved") await onSaved?.(outcome.id);
  return toReply(outcome);
}

export async function addSizesIn(catalogId: string, productId: unknown, sizes: unknown): Promise<EditReply<{ ids: string[] }>> {
  const parsed = z.object({ productId: uuid, sizes: sizesInput }).safeParse({ productId, sizes });
  if (!parsed.success) return { status: "invalid", field: "size", message: parsed.error.issues[0]?.message ?? "Couldn't add the sizes." };
  return toReply(await addSizes(catalogId, parsed.data.productId, parsed.data.sizes));
}

export async function renameSizeIn(catalogId: string, sizeId: unknown, label: unknown): Promise<EditReply> {
  const parsed = z.object({ id: uuid, label: sizeLabel }).safeParse({ id: sizeId, label });
  if (!parsed.success) return { status: "invalid", field: "label", message: fieldErrors(parsed.error).label ?? reload };
  return toReply(await renameSize(catalogId, parsed.data.id, parsed.data.label));
}

export async function setSizeSkuIn(catalogId: string, sizeId: unknown, sku: unknown): Promise<EditReply> {
  const parsed = z.object({ id: uuid, sku: sizeSku }).safeParse({ id: sizeId, sku });
  if (!parsed.success) return { status: "invalid", field: "sku", message: fieldErrors(parsed.error).sku ?? reload };
  return toReply(await setSizeSku(catalogId, parsed.data.id, parsed.data.sku));
}

/** The colorway's sizes, first to last: exactly its own. */
export async function reorderSizesIn(catalogId: string, productId: unknown, sizeIds: unknown): Promise<EditReply> {
  const parsed = z.object({ productId: uuid, ids: z.array(uuid).min(1).max(100) }).safeParse({ productId, ids: sizeIds });
  if (!parsed.success) return miss;
  return toReply(await reorderSizes(catalogId, parsed.data.productId, parsed.data.ids));
}

/** Refused with a message while the size has stock history. */
export async function deleteSizeIn(catalogId: string, sizeId: unknown): Promise<EditReply> {
  if (!uuid.safeParse(sizeId).success) return miss;
  return toReply(await deleteSize(catalogId, sizeId as string));
}
