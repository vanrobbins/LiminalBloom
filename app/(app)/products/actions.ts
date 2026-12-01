"use server";

// Saving the library's forms (spec §5.2). Input is parsed here, never trusted
// from the browser, and the store comes from the session (CODESTYLE rule 8).

import { z } from "zod";

import { statusChangeNeeds } from "@/lib/access/rank";
import { requireSwitchForAction } from "@/lib/current-member";
import { catalogEditableFromStore, setByCompanyText } from "@/lib/catalog/store-kind";
import { deleteCatalogProduct } from "@/lib/catalog/delete";
import { createCatalogCategory, createCatalogProduct, updateCatalogProduct } from "@/lib/catalog/write";
import { carryProduct } from "@/lib/products/carry";
import { deleteImagesQuietly, withoutSeedImages } from "@/lib/products/images";
import { listCategories, type CategoryRow } from "@/lib/products/queries";
import { categoryInput, fieldErrors, productInput } from "@/lib/products/schemas";
import { createCategory } from "@/lib/products/category-write";
import { styleCategoryText } from "@/lib/products/style-reply";
import { createProduct, deleteProduct, productStatus, productStatusRow, setProductStatus, updateProduct } from "@/lib/products/write";

export type FormResult =
  | { status: "saved"; id: string }
  | { status: "invalid"; errors: Record<string, string> }
  | { status: "conflict" }
  | { status: "forbidden" };

const uuid = z.uuid();
const isVersion = (v: number) => Number.isInteger(v) && v >= 1;

export async function saveProduct(productId: string | null, expectedVersion: number | null, raw: unknown): Promise<FormResult> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { activeStoreId } = check.member;
  const parsed = productInput.safeParse(raw);
  if (!parsed.success) return { status: "invalid", errors: fieldErrors(parsed.error) };

  // An edit needs both its id and the version it was loaded at; one without the other is not a create.
  if ((productId === null) !== (expectedVersion === null)) {
    return { status: "invalid", errors: { name: "Couldn't save this product. Reload and try again." } };
  }
  const isEdit = productId !== null && expectedVersion !== null;
  if (isEdit && (!uuid.safeParse(productId).success || !isVersion(expectedVersion))) return { status: "conflict" };

  // The form carries a status too. Changing it needs the same switch as the status control, so
  // products.edit alone is no way round products.stock and products.sale. A new product starts in stock.
  const from = isEdit ? await productStatus(activeStoreId, productId) : "in_stock";
  if (from && from !== parsed.data.status) {
    const needs = statusChangeNeeds(from, parsed.data.status);
    if (needs !== "unchanged" && (await requireSwitchForAction(needs)).status === "forbidden") return { status: "forbidden" };
  }
  const result = isEdit
    ? await updateProduct(activeStoreId, productId, expectedVersion, parsed.data)
    : await createProduct(activeStoreId, parsed.data);

  switch (result.status) {
    case "saved":
      return { status: "saved", id: "id" in result && typeof result.id === "string" ? result.id : (productId as string) };
    case "duplicate":
      return { status: "invalid", errors: { styleNumber: "Another product already uses this style number." } };
    case "not-found":
      return { status: "invalid", errors: { categoryId: "That category no longer exists. Choose another." } };
    case "style-category":
      return { status: "invalid", errors: { categoryId: styleCategoryText } };
    case "conflict":
      return { status: "conflict" };
    case "set-by-company": {
      // A company.catalog holder of this store's company edits the definition itself, through withCatalog.
      const catalogId = await catalogEditableFromStore(activeStoreId, check.member.company);
      if (catalogId === null) return { status: "invalid", errors: { name: setByCompanyText(result.company) } };
      // A stale status is caught before the definition is written, so a conflict never follows a saved edit.
      const statusChanges = isEdit && from !== null && from !== parsed.data.status;
      const carried = statusChanges ? await productStatusRow(activeStoreId, productId) : null;
      if (statusChanges && (!carried || carried.status !== from)) return { status: "conflict" };
      const edited = isEdit ? await updateCatalogProduct(catalogId, productId, expectedVersion, parsed.data) : await createCatalogProduct(catalogId, parsed.data);
      if (edited.status === "saved") {
        const id = "id" in edited && typeof edited.id === "string" ? edited.id : (productId as string);
        // Status is this store's own fact, which the catalog write ignores: the form's choice is written to the carried row here (the switch was checked above).
        if (!isEdit) {
          // The person made it from this store and expects to see it here: carry it (store's choice), in the status the form chose.
          // A failed carry or status leaves the product in the catalog; conflict makes the person reload and see it as it is.
          if ((await carryProduct(activeStoreId, id)).status === "not-found") return { status: "conflict" };
          if (parsed.data.status !== "in_stock" && (await setProductStatus(activeStoreId, id, 1, "in_stock", parsed.data.status)).status !== "saved") return { status: "conflict" };
        } else if (statusChanges && carried && from) {
          // Only a status change between the check above and here can fail this, after the definition saved.
          if ((await setProductStatus(activeStoreId, id, carried.version, from, parsed.data.status)).status !== "saved") return { status: "conflict" };
        }
        return { status: "saved", id };
      }
      if (edited.status === "duplicate") return { status: "invalid", errors: { styleNumber: "Another product already uses this style number." } };
      if (edited.status === "not-found") return { status: "invalid", errors: { categoryId: "That category no longer exists. Choose another." } };
      if (edited.status === "style-category") return { status: "invalid", errors: { categoryId: styleCategoryText } };
      return { status: "conflict" };
    }
  }
}

export async function removeProduct(
  productId: string,
  expectedVersion: number,
): Promise<{ status: "saved" } | { status: "conflict" } | { status: "forbidden" } | { status: "placed"; message: string }> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { activeStoreId } = check.member;
  if (!uuid.safeParse(productId).success || !isVersion(expectedVersion)) return { status: "conflict" };
  const result = await deleteProduct(activeStoreId, productId, expectedVersion);
  if (result.status === "set-by-company") {
    // A company.catalog holder of this store's company deletes from the company's catalog, which refuses while it is placed anywhere.
    const catalogId = await catalogEditableFromStore(activeStoreId, check.member.company);
    if (catalogId === null) return { status: "forbidden" };
    const deleted = await deleteCatalogProduct(catalogId, productId, expectedVersion);
    if (deleted.status === "placed") return { status: "placed", message: deleted.message };
    if (deleted.status !== "saved") return { status: "conflict" };
    if (deleted.imagePath) await deleteImagesQuietly(withoutSeedImages([deleted.imagePath]));
    return { status: "saved" };
  }
  if (result.status !== "saved") return { status: "conflict" };
  // Seed images are shared between products; only a user's own upload goes.
  if (result.imagePath) await deleteImagesQuietly(withoutSeedImages([result.imagePath]));
  return { status: "saved" };
}

/** "New category…" from the product form: a name, with the usual defaults. */
export async function addCategory(name: string): Promise<{ status: "saved"; category: CategoryRow } | { status: "invalid"; message: string } | { status: "forbidden" }> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { activeStoreId } = check.member;
  const parsed = categoryInput.safeParse({ name, sideHungColumns: 2, sideHungRows: 3, faceOutColumns: 4, faceOutRows: 3, foldedColumns: 4, foldedRows: 2 });
  if (!parsed.success) return { status: "invalid", message: fieldErrors(parsed.error).name ?? "Enter a name." };
  const result = await createCategory(activeStoreId, parsed.data);
  if (result.status === "duplicate") return { status: "invalid", message: "There is already a category with that name." };
  let id = result.status === "saved" ? result.id : null;
  if (result.status === "set-by-company") {
    // A company.catalog holder of this store's company adds it to the company's catalog.
    const catalogId = await catalogEditableFromStore(activeStoreId, check.member.company);
    if (catalogId === null) return { status: "invalid", message: setByCompanyText(result.company) };
    const added = await createCatalogCategory(catalogId, parsed.data);
    if (added.status === "duplicate") return { status: "invalid", message: "There is already a category with that name." };
    id = added.status === "saved" ? added.id : null;
  }
  if (id === null) return { status: "invalid", message: "Couldn't add the category. Try again." };
  const category = (await listCategories(activeStoreId)).find((c) => c.id === id);
  if (!category) return { status: "invalid", message: "Couldn't add the category. Try again." };
  return { status: "saved", category };
}
