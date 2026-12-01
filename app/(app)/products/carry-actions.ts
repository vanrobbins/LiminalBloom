"use server";

// Carry, Carry all shown and Stop carrying in a company store (0.7.3 spec §4.1). The store comes from the
// session; ids are checked before any query.

import { z } from "zod";

import { requireSwitchForAction } from "@/lib/current-member";
import { deleteImagesQuietly } from "@/lib/products/images";
import { carryAll, carryProduct, carryStyle, stopCarrying, stopCarryingReach, type StopCarryingReach } from "@/lib/products/carry";

const uuid = z.uuid();

export type CarryReply = { status: "saved" } | { status: "not-found" } | { status: "forbidden" };

export async function carry(productId: string): Promise<CarryReply> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  if (!uuid.safeParse(productId).success) return { status: "not-found" };
  const result = await carryProduct(check.member.activeStoreId, productId);
  return result.status === "not-found" ? { status: "not-found" } : { status: "saved" };
}

export async function carryAllShown(productIds: string[]): Promise<{ status: "saved"; count: number } | { status: "too-many"; message: string } | { status: "forbidden" } | { status: "not-found" }> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  if (!z.array(uuid).safeParse(productIds).success) return { status: "not-found" };
  const result = await carryAll(check.member.activeStoreId, productIds);
  return result.status === "carried" ? { status: "saved", count: result.count } : { status: "too-many", message: result.message };
}

/** "Carry all 4 colorways": every colorway of the style, in one write. */
export async function carryStyleAction(styleId: string): Promise<{ status: "saved"; count: number; colorways: number } | { status: "forbidden" } | { status: "not-found" }> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  if (!uuid.safeParse(styleId).success) return { status: "not-found" };
  const result = await carryStyle(check.member.activeStoreId, styleId);
  return result.status === "carried" ? { status: "saved", count: result.count, colorways: result.colorways } : { status: "not-found" };
}

/** What Stop carrying would remove, for the confirm. */
export async function stopCarryingPreview(productId: string): Promise<({ status: "ok" } & StopCarryingReach) | { status: "forbidden" } | { status: "not-found" }> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  if (!uuid.safeParse(productId).success) return { status: "not-found" };
  return { status: "ok", ...(await stopCarryingReach(check.member.activeStoreId, productId)) };
}

export async function stopCarryingProduct(productId: string): Promise<{ status: "saved"; assignedBy: string | null } | { status: "not-found" } | { status: "conflict" } | { status: "forbidden" }> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  if (!uuid.safeParse(productId).success) return { status: "not-found" };
  const result = await stopCarrying(check.member.activeStoreId, productId);
  if (result.status === "conflict") return { status: "conflict" };
  if (result.status !== "stopped") return { status: "not-found" };
  // The store's own image goes with the carried row; the file goes once the database has committed.
  if (result.imageOverride) await deleteImagesQuietly([result.imageOverride]);
  return { status: "saved", assignedBy: result.assignedBy };
}
