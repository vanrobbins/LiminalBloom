"use server";

// Saving and deleting categories (spec §5.1, §5.3). Deleting sends back the
// count the dialog showed, so no more products go than the person agreed to.

import { z } from "zod";

import { requireSwitchForAction } from "@/lib/current-member";
import { catalogEditableFromStore, setByCompanyText } from "@/lib/catalog/store-kind";
import { deleteCatalogCategory } from "@/lib/catalog/delete";
import { createCatalogCategory, updateCatalogCategory } from "@/lib/catalog/write";
import { deleteImagesQuietly, withoutSeedImages } from "@/lib/products/images";
import { categoryInput, fieldErrors } from "@/lib/products/schemas";
import { createCategory, deleteCategory, updateCategory } from "@/lib/products/category-write";

export type CategoryFormResult =
  | { status: "saved" }
  | { status: "invalid"; errors: Record<string, string> }
  | { status: "conflict" }
  | { status: "forbidden" };

const uuid = z.uuid();
const isVersion = (v: number) => Number.isInteger(v) && v >= 1;

export async function saveCategory(id: string | null, expectedVersion: number | null, raw: unknown): Promise<CategoryFormResult> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { activeStoreId } = check.member;
  const parsed = categoryInput.safeParse(raw);
  if (!parsed.success) return { status: "invalid", errors: fieldErrors(parsed.error) };
  // An edit needs both its id and the version it was loaded at; one without the other is not a create.
  if ((id === null) !== (expectedVersion === null)) return { status: "conflict" };
  const isEdit = id !== null && expectedVersion !== null;
  if (isEdit && (!uuid.safeParse(id).success || !isVersion(expectedVersion))) return { status: "conflict" };
  const result = isEdit
    ? await updateCategory(activeStoreId, id, expectedVersion, parsed.data)
    : await createCategory(activeStoreId, parsed.data);
  if (result.status === "saved") return { status: "saved" };
  if (result.status === "duplicate") return { status: "invalid", errors: { name: "There is already a category with that name." } };
  if (result.status === "set-by-company") {
    // A company.catalog holder of this store's company edits the company's category, through withCatalog.
    const catalogId = await catalogEditableFromStore(activeStoreId, check.member.company);
    if (catalogId === null) return { status: "invalid", errors: { name: setByCompanyText(result.company) } };
    const edited = isEdit ? await updateCatalogCategory(catalogId, id, expectedVersion, parsed.data) : await createCatalogCategory(catalogId, parsed.data);
    if (edited.status === "saved") return { status: "saved" };
    if (edited.status === "duplicate") return { status: "invalid", errors: { name: "There is already a category with that name." } };
  }
  return { status: "conflict" };
}

export async function removeCategory(
  id: string,
  expectedVersion: number,
  expectedCount: number,
): Promise<{ status: "saved" } | { status: "conflict" } | { status: "count-changed"; count: number } | { status: "forbidden" } | { status: "placed"; message: string }> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { activeStoreId } = check.member;
  if (!uuid.safeParse(id).success || !isVersion(expectedVersion) || !Number.isInteger(expectedCount) || expectedCount < 0) {
    return { status: "conflict" };
  }
  const result = await deleteCategory(activeStoreId, id, expectedVersion, expectedCount);
  if (result.status === "set-by-company") {
    // A company.catalog holder of this store's company deletes from the company's catalog, refused while any of its products is placed.
    const catalogId = await catalogEditableFromStore(activeStoreId, check.member.company);
    if (catalogId === null) return { status: "forbidden" };
    const deleted = await deleteCatalogCategory(catalogId, id, expectedVersion, expectedCount);
    if (deleted.status === "placed") return { status: "placed", message: deleted.message };
    if (deleted.status === "not-found") return { status: "conflict" };
    if (deleted.status !== "saved") return deleted;
    await deleteImagesQuietly(withoutSeedImages(deleted.imagePaths));
    return { status: "saved" };
  }
  if (result.status !== "saved") return result;
  // Seed images are shared between products; only a user's own uploads go.
  await deleteImagesQuietly(withoutSeedImages(result.imagePaths));
  return { status: "saved" };
}
