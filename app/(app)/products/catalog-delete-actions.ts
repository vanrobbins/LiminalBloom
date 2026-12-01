"use server";

// Force delete from a company store's product page (0.7.3 spec §4.2, §4.1). The same action as /company/catalog's,
// reached from the store for a `company.catalog` holder: the catalog and the company come from the session's
// store and role (catalogEditableFromStore), never from the request.

import { z } from "zod";

import { catalogEditableFromStore } from "@/lib/catalog/store-kind";
import { forceDeleteCatalogProduct, forceDeleteReach } from "@/lib/catalog/delete";
import { requireSwitchForAction } from "@/lib/current-member";
import { deleteImagesQuietly, withoutSeedImages } from "@/lib/products/images";

const uuid = z.uuid();

/** What Force delete will take with it, for its confirm. */
export async function forceDeletePreview(
  productId: string,
): Promise<{ status: "ok"; stores: number; planograms: number; locations: number } | { status: "forbidden" } | { status: "not-found" }> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogEditableFromStore(check.member.activeStoreId, check.member.company);
  if (catalogId === null) return { status: "forbidden" };
  if (!uuid.safeParse(productId).success) return { status: "not-found" };
  const reach = await forceDeleteReach(catalogId, productId);
  return reach ? { status: "ok", stores: reach.stores, planograms: reach.planograms, locations: reach.locations } : { status: "not-found" };
}

export async function forceRemoveProduct(
  productId: string,
  expectedVersion: number,
  typedName: string,
): Promise<{ status: "saved" } | { status: "name-mismatch"; message: string } | { status: "conflict" } | { status: "not-found" } | { status: "forbidden" }> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { member } = check;
  const catalogId = await catalogEditableFromStore(member.activeStoreId, member.company);
  if (catalogId === null || !member.company) return { status: "forbidden" };
  if (!uuid.safeParse(productId).success || !Number.isInteger(expectedVersion) || expectedVersion < 1 || typeof typedName !== "string") return { status: "not-found" };
  const result = await forceDeleteCatalogProduct({ companyId: member.company.id, catalogId, actor: { userId: member.user.id, name: member.user.name } }, productId, expectedVersion, typedName);
  if (result.status !== "saved") return result;
  if (result.imagePath) await deleteImagesQuietly(withoutSeedImages([result.imagePath]));
  return { status: "saved" };
}
