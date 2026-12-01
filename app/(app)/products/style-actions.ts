"use server";

// Styles and colorways (0.7.4 spec §12): group, rename, number, order, ungroup, Add colorway. Catalog owner
// only (lib/products/catalog-owner.ts); the catalog comes from the session's store, never the request.
// Input is parsed here.

import { z } from "zod";

import { companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { carryProduct } from "@/lib/products/carry";
import { catalogOwner } from "@/lib/products/catalog-owner";
import { fieldErrors, productInput } from "@/lib/products/schemas";
import { toReply, type EditReply } from "@/lib/products/style-reply";
import { styleName, styleNumber, version } from "@/lib/products/style-schemas";
import { addColorway, addToStyle, createStyle, removeFromStyle, renameStyle, reorderColorways, setStyleNumber } from "@/lib/products/styles";
import { colorwayPrefill, type ColorwayPrefill } from "@/lib/products/styles-read";

const uuid = z.uuid();
const miss = { status: "not-found" } as const;
const reload = "Couldn't save. Reload and try again.";

export async function createStyleAction(productId: unknown): Promise<EditReply<{ styleId: string }>> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  if (!uuid.safeParse(productId).success) return miss;
  return toReply(await createStyle(owner.catalogId, productId as string));
}

export async function addToStyleAction(productId: unknown, styleId: unknown): Promise<EditReply> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  if (!uuid.safeParse(productId).success || !uuid.safeParse(styleId).success) return miss;
  return toReply(await addToStyle(owner.catalogId, productId as string, styleId as string));
}

export async function removeFromStyleAction(productId: unknown): Promise<EditReply> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  if (!uuid.safeParse(productId).success) return miss;
  return toReply(await removeFromStyle(owner.catalogId, productId as string));
}

export async function renameStyleAction(styleId: unknown, expectedVersion: unknown, name: unknown): Promise<EditReply> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  const parsed = z.object({ id: uuid, version, name: styleName }).safeParse({ id: styleId, version: expectedVersion, name });
  if (!parsed.success) return { status: "invalid", field: "name", message: fieldErrors(parsed.error).name ?? reload };
  return toReply(await renameStyle(owner.catalogId, parsed.data.id, parsed.data.version, parsed.data.name));
}

export async function setStyleNumberAction(styleId: unknown, expectedVersion: unknown, number: unknown): Promise<EditReply> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  const parsed = z.object({ id: uuid, version, number: styleNumber }).safeParse({ id: styleId, version: expectedVersion, number });
  if (!parsed.success) return { status: "invalid", field: "styleNumber", message: fieldErrors(parsed.error).number ?? reload };
  return toReply(await setStyleNumber(owner.catalogId, parsed.data.id, parsed.data.version, parsed.data.number));
}

/** The colorways of a style, first to last: exactly the style's own, no more and no fewer. */
export async function reorderColorwaysAction(styleId: unknown, productIds: unknown): Promise<EditReply> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  const parsed = z.object({ styleId: uuid, ids: z.array(uuid).min(1).max(200) }).safeParse({ styleId, ids: productIds });
  if (!parsed.success) return miss;
  return toReply(await reorderColorways(owner.catalogId, parsed.data.styleId, parsed.data.ids));
}

/** What the Add colorway form starts from. */
export async function colorwayPrefillAction(sourceId: unknown): Promise<EditReply<{ prefill: ColorwayPrefill }>> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  if (!uuid.safeParse(sourceId).success) return miss;
  const prefill = await colorwayPrefill(owner.catalogId, sourceId as string);
  return prefill ? { status: "saved", prefill } : miss;
}

/** Saves the filled-in form as a new colorway of the source's style. A standalone store carries what it makes, as Save does. */
export async function addColorwayAction(sourceId: unknown, raw: unknown): Promise<EditReply<{ id: string; styleId: string }>> {
  const owner = await catalogOwner();
  if (owner.status === "forbidden") return owner;
  if (!uuid.safeParse(sourceId).success) return miss;
  const parsed = productInput.safeParse(raw);
  if (!parsed.success) {
    const [field, message] = Object.entries(fieldErrors(parsed.error))[0];
    return { status: "invalid", field, message };
  }
  const outcome = await addColorway(owner.catalogId, sourceId as string, parsed.data);
  if (outcome.status === "saved") {
    const { activeStoreId } = owner.member;
    if ((await companyOfStoreCatalog(activeStoreId)) === null) await carryProduct(activeStoreId, outcome.id);
  }
  return toReply(outcome);
}
