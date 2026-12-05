"use server";

// Uploading a product's image (spec §5.4). The browser has already shrunk it;
// the server trusts none of that and checks the products.edit switch, size and the file's
// real type before anything is stored.

import { z } from "zod";

import { requireSwitchForAction } from "@/lib/current-member";
import { IMAGE_EXTENSION, MAX_UPLOAD_BYTES, sniffImageType, tooManyPixels } from "@/lib/products/image-check";
import { catalogEditableFromStore, companyOfStoreCatalog, setByCompanyText } from "@/lib/catalog/store-kind";
import { setCatalogProductImage } from "@/lib/catalog/write";
import { catalogIdFor } from "@/lib/db/with-catalog";
import { catalogImagePath, deleteImagesQuietly, overridePath, putImage, withoutSeedImages } from "@/lib/products/images";
import { imageKeyOf } from "@/lib/products/queries";
import { setStoreImage } from "@/lib/products/store-image";
import { setProductImage } from "@/lib/products/write";

export type UploadResult = { status: "saved"; imageKey: string } | { status: "error"; message: string } | { status: "forbidden" };

const refuse = (message: string): UploadResult => ({ status: "error", message });

export async function uploadProductImage(productId: string, form: FormData): Promise<UploadResult> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { activeStoreId } = check.member;
  if (!z.uuid().safeParse(productId).success) return refuse("That product no longer exists.");

  // In a company store the image is the company's definition: only a company.catalog holder of that company changes it, and it is
  // written through the catalog (no carried row needed). Everyone else there is refused, as for any other definition (0.7.3 spec §3).
  const company = await companyOfStoreCatalog(activeStoreId);
  const editableCatalogId = company === null ? null : await catalogEditableFromStore(activeStoreId, check.member.company);
  if (company !== null && editableCatalogId === null) return refuse(setByCompanyText(company));

  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return refuse("Choose an image.");
  if (file.size > MAX_UPLOAD_BYTES) return refuse("That image is over 2 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) return refuse("Use a JPEG, PNG or WebP image.");
  if (tooManyPixels(bytes)) return refuse("That image is over 4096 pixels on a side.");

  // The store's catalog, never the request's: the image belongs to the catalog's product (0.7.3 spec §5).
  const path = catalogImagePath(editableCatalogId ?? (await catalogIdFor(activeStoreId)), productId, IMAGE_EXTENSION[type]);
  try {
    await putImage(path, Buffer.from(bytes), type);
  } catch (error) {
    console.error("Could not upload product image", path, error);
    return refuse("Couldn't save the image. Try again.");
  }

  // The product check doubles as the store check: another store's id is "not found".
  const result = editableCatalogId === null ? await setProductImage(activeStoreId, productId, path) : await setCatalogProductImage(editableCatalogId, productId, path);
  if (result.status !== "saved") {
    await deleteImagesQuietly([path]);
    return refuse(result.status === "set-by-company" ? setByCompanyText(result.company) : "That product no longer exists.");
  }
  if (result.previous) await deleteImagesQuietly(withoutSeedImages([result.previous]));
  return { status: "saved", imageKey: imageKeyOf(path) ?? "" };
}

/** A company store's own image for a carried product ("Use our own image", 0.7.3 spec §4.1, §5). */
export async function uploadStoreImage(productId: string, form: FormData): Promise<UploadResult> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  const { activeStoreId } = check.member;
  if (!z.uuid().safeParse(productId).success) return refuse("That product no longer exists.");

  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return refuse("Choose an image.");
  if (file.size > MAX_UPLOAD_BYTES) return refuse("That image is over 2 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) return refuse("Use a JPEG, PNG or WebP image.");
  if (tooManyPixels(bytes)) return refuse("That image is over 4096 pixels on a side.");

  const path = overridePath(activeStoreId, productId, IMAGE_EXTENSION[type]);
  try {
    await putImage(path, Buffer.from(bytes), type);
  } catch (error) {
    console.error("Could not upload store image", path, error);
    return refuse("Couldn't save the image. Try again.");
  }

  const result = await setStoreImage(activeStoreId, productId, path);
  if (result.status !== "saved") {
    await deleteImagesQuietly([path]);
    return refuse(result.status === "standalone" ? "This store's product images are set on the product." : "That product no longer exists.");
  }
  if (result.previous) await deleteImagesQuietly([result.previous]);
  return { status: "saved", imageKey: imageKeyOf(path) ?? "" };
}

/** "Use the company image": clears the override and deletes its file. The key is the company image's, or "" when it has none. */
export async function clearStoreImage(productId: string): Promise<UploadResult> {
  const check = await requireSwitchForAction("products.edit");
  if (check.status === "forbidden") return { status: "forbidden" };
  if (!z.uuid().safeParse(productId).success) return refuse("That product no longer exists.");
  const result = await setStoreImage(check.member.activeStoreId, productId, null);
  if (result.status !== "saved") return refuse("That product no longer exists.");
  if (result.previous) await deleteImagesQuietly([result.previous]);
  return { status: "saved", imageKey: imageKeyOf(result.companyImage) ?? "" };
}
