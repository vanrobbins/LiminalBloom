"use server";

// Saving the library's forms (spec §5.2). Input is parsed here, never trusted
// from the browser, and the store comes from the session (CODESTYLE rule 8).

import { z } from "zod";

import { statusChangeNeeds } from "@/lib/access/rank";
import { requireSwitchForAction } from "@/lib/current-member";
import { setByCompanyText } from "@/lib/catalog/store-kind";
import { deleteImagesQuietly, withoutSeedImages } from "@/lib/products/images";
import { listCategories, type CategoryRow } from "@/lib/products/queries";
import { categoryInput, fieldErrors, productInput } from "@/lib/products/schemas";
import { createCategory } from "@/lib/products/category-write";
import { createProduct, deleteProduct, productStatus, updateProduct } from "@/lib/products/write";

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
    case "conflict":
      return { status: "conflict" };
    // TODO(C5): a company.catalog holder edits through withCatalog here instead of being refused.
    case "set-by-company":
      return { status: "invalid", errors: { name: setByCompanyText(result.company) } };
  }
}

export async function removeProduct(productId: string, expectedVersion: number): Promise<{ status: "saved" } | { status: "conflict" } | { status: "forbidden" }> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { activeStoreId } = check.member;
  if (!uuid.safeParse(productId).success || !isVersion(expectedVersion)) return { status: "conflict" };
  const result = await deleteProduct(activeStoreId, productId, expectedVersion);
  if (result.status === "set-by-company") return { status: "forbidden" };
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
  if (result.status === "set-by-company") return { status: "invalid", message: setByCompanyText(result.company) };
  if (result.status !== "saved") return { status: "invalid", message: "Couldn't add the category. Try again." };
  const category = (await listCategories(activeStoreId)).find((c) => c.id === result.id);
  if (!category) return { status: "invalid", message: "Couldn't add the category. Try again." };
  return { status: "saved", category };
}
