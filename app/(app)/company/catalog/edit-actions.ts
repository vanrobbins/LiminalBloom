"use server";

// /company/catalog's edits (0.7.3 spec §3, §4.2): products, categories, images, delete and force delete. Each needs
// `company.catalog` and runs through withCatalog; the catalog and the company come from the company guard, never
// the request. The replies match the store screens' (app/(app)/products/actions.ts), so the same forms use either.

import { z } from "zod";

import { requireCompanyForAction } from "@/lib/companies/guard";
import { catalogIdForCompany } from "@/lib/db/with-catalog";
import { deleteCatalogCategory, deleteCatalogProduct, forceDeleteCatalogProduct, forceDeleteReach } from "@/lib/catalog/delete";
import { createCatalogCategory, createCatalogProduct, setCatalogProductImage, updateCatalogCategory, updateCatalogProduct } from "@/lib/catalog/write";
import { catalogCategories } from "@/lib/catalog/queries";
import { IMAGE_EXTENSION, MAX_UPLOAD_BYTES, sniffImageType, tooManyPixels } from "@/lib/products/image-check";
import { catalogImagePath, deleteImagesQuietly, putImage, withoutSeedImages } from "@/lib/products/images";
import { imageKeyOf, type CategoryRow } from "@/lib/products/queries";
import { categoryInput, fieldErrors, productInput } from "@/lib/products/schemas";

import type { UploadResult } from "@/app/(app)/products/image-actions";
import type { FormResult } from "@/app/(app)/products/actions";
import type { CategoryFormResult } from "@/app/(app)/products/categories/actions";

const uuid = z.uuid();
const isVersion = (v: number) => Number.isInteger(v) && v >= 1;
const refuse = (message: string): UploadResult => ({ status: "error", message });

export async function saveCatalogProduct(productId: string | null, expectedVersion: number | null, raw: unknown): Promise<FormResult> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdForCompany(check.person.company.id);
  const parsed = productInput.safeParse(raw);
  if (!parsed.success) return { status: "invalid", errors: fieldErrors(parsed.error) };
  // An edit needs both its id and the version it was loaded at; one without the other is not a create.
  if ((productId === null) !== (expectedVersion === null)) return { status: "invalid", errors: { name: "Couldn't save this product. Reload and try again." } };
  const isEdit = productId !== null && expectedVersion !== null;
  if (isEdit && (!uuid.safeParse(productId).success || !isVersion(expectedVersion))) return { status: "conflict" };
  // The form's status is a store's fact: the catalog keeps none, and createCatalogProduct ignores it.
  const result = isEdit ? await updateCatalogProduct(catalogId, productId, expectedVersion, parsed.data) : await createCatalogProduct(catalogId, parsed.data);
  switch (result.status) {
    case "saved":
      return { status: "saved", id: "id" in result && typeof result.id === "string" ? result.id : (productId as string) };
    case "duplicate":
      return { status: "invalid", errors: { styleNumber: "Another product already uses this style number." } };
    case "not-found":
      return { status: "invalid", errors: { categoryId: "That category no longer exists. Choose another." } };
    default:
      return { status: "conflict" };
  }
}

export async function removeCatalogProduct(
  productId: string,
  expectedVersion: number,
): Promise<{ status: "saved" } | { status: "conflict" } | { status: "forbidden" } | { status: "placed"; message: string }> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdForCompany(check.person.company.id);
  if (!uuid.safeParse(productId).success || !isVersion(expectedVersion)) return { status: "conflict" };
  const deleted = await deleteCatalogProduct(catalogId, productId, expectedVersion);
  if (deleted.status === "placed") return { status: "placed", message: deleted.message };
  if (deleted.status !== "saved") return { status: "conflict" };
  if (deleted.imagePath) await deleteImagesQuietly(withoutSeedImages([deleted.imagePath]));
  return { status: "saved" };
}

/** What Force delete will take with it, for its confirm. */
export async function forceDeleteCatalogPreview(
  productId: string,
): Promise<{ status: "ok"; stores: number; planograms: number; locations: number } | { status: "forbidden" } | { status: "not-found" }> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdForCompany(check.person.company.id);
  if (!uuid.safeParse(productId).success) return { status: "not-found" };
  const reach = await forceDeleteReach(catalogId, productId);
  return reach ? { status: "ok", stores: reach.stores, planograms: reach.planograms, locations: reach.locations } : { status: "not-found" };
}

export async function forceRemoveCatalogProduct(
  productId: string,
  expectedVersion: number,
  typedName: string,
): Promise<{ status: "saved" } | { status: "name-mismatch"; message: string } | { status: "conflict" } | { status: "not-found" } | { status: "forbidden" }> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdForCompany(check.person.company.id);
  if (!uuid.safeParse(productId).success || !isVersion(expectedVersion) || typeof typedName !== "string") return { status: "not-found" };
  const { person } = check;
  const result = await forceDeleteCatalogProduct({ companyId: person.company.id, catalogId, actor: { userId: person.user.id, name: person.user.name } }, productId, expectedVersion, typedName);
  if (result.status !== "saved") return result;
  if (result.imagePath) await deleteImagesQuietly(withoutSeedImages([result.imagePath]));
  return { status: "saved" };
}

/** A product's image: stored under the catalog's own prefix (spec §5), and replaces (then deletes) the old one. */
export async function uploadCatalogProductImage(productId: string, form: FormData): Promise<UploadResult> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdForCompany(check.person.company.id);
  if (!uuid.safeParse(productId).success) return refuse("That product no longer exists.");
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return refuse("Choose an image.");
  if (file.size > MAX_UPLOAD_BYTES) return refuse("That image is over 2 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) return refuse("Use a JPEG, PNG or WebP image.");
  if (tooManyPixels(bytes)) return refuse("That image is over 4096 pixels on a side.");

  const path = catalogImagePath(catalogId, productId, IMAGE_EXTENSION[type]);
  try {
    await putImage(path, Buffer.from(bytes), type);
  } catch (error) {
    console.error("Could not upload catalog product image", path, error);
    return refuse("Couldn't save the image. Try again.");
  }
  // The product check doubles as the catalog check: another company's id is "not found".
  const result = await setCatalogProductImage(catalogId, productId, path);
  if (result.status !== "saved") {
    await deleteImagesQuietly([path]);
    return refuse("That product no longer exists.");
  }
  if (result.previous) await deleteImagesQuietly(withoutSeedImages([result.previous]));
  return { status: "saved", imageKey: imageKeyOf(path) ?? "" };
}

/** "New category…" from the product form: a name, with the usual defaults. */
export async function addCatalogCategory(name: string): Promise<{ status: "saved"; category: CategoryRow } | { status: "invalid"; message: string } | { status: "forbidden" }> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdForCompany(check.person.company.id);
  const parsed = categoryInput.safeParse({ name, sideHungColumns: 2, sideHungRows: 3, faceOutColumns: 4, faceOutRows: 3, foldedColumns: 4, foldedRows: 2 });
  if (!parsed.success) return { status: "invalid", message: fieldErrors(parsed.error).name ?? "Enter a name." };
  const added = await createCatalogCategory(catalogId, parsed.data);
  if (added.status === "duplicate") return { status: "invalid", message: "There is already a category with that name." };
  const category = added.status === "saved" ? (await catalogCategories(catalogId)).find((c) => c.id === added.id) : undefined;
  return category ? { status: "saved", category } : { status: "invalid", message: "Couldn't add the category. Try again." };
}

export async function saveCatalogCategory(id: string | null, expectedVersion: number | null, raw: unknown): Promise<CategoryFormResult> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdForCompany(check.person.company.id);
  const parsed = categoryInput.safeParse(raw);
  if (!parsed.success) return { status: "invalid", errors: fieldErrors(parsed.error) };
  if ((id === null) !== (expectedVersion === null)) return { status: "conflict" };
  const isEdit = id !== null && expectedVersion !== null;
  if (isEdit && (!uuid.safeParse(id).success || !isVersion(expectedVersion))) return { status: "conflict" };
  const result = isEdit ? await updateCatalogCategory(catalogId, id, expectedVersion, parsed.data) : await createCatalogCategory(catalogId, parsed.data);
  if (result.status === "saved") return { status: "saved" };
  if (result.status === "duplicate") return { status: "invalid", errors: { name: "There is already a category with that name." } };
  return { status: "conflict" };
}

export async function removeCatalogCategory(
  id: string,
  expectedVersion: number,
  expectedCount: number,
): Promise<{ status: "saved" } | { status: "conflict" } | { status: "count-changed"; count: number } | { status: "forbidden" } | { status: "placed"; message: string }> {
  const check = await requireCompanyForAction("company.catalog");
  if (check.status === "forbidden") return { status: "forbidden" };
  const catalogId = await catalogIdForCompany(check.person.company.id);
  if (!uuid.safeParse(id).success || !isVersion(expectedVersion) || !Number.isInteger(expectedCount) || expectedCount < 0) return { status: "conflict" };
  const deleted = await deleteCatalogCategory(catalogId, id, expectedVersion, expectedCount);
  if (deleted.status === "placed") return { status: "placed", message: deleted.message };
  if (deleted.status === "not-found") return { status: "conflict" };
  if (deleted.status !== "saved") return deleted;
  await deleteImagesQuietly(withoutSeedImages(deleted.imagePaths));
  return { status: "saved" };
}

