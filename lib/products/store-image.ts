// A company store's own image for a carried product (0.7.3 spec §4.1, §5): `store_products.image_override`.
// Written through withStore, so row-level security pins the store; the product's own image is never touched.
// The row's version is left alone: it is the status control's guard, and an image change must not make a
// status change made a moment earlier look stale.

import "server-only";

import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { products, storeProducts } from "@/db/schema";
import { companyOfStoreCatalog } from "@/lib/catalog/store-kind";
import { withStore } from "@/lib/db/with-store";

import { attempt, guarded } from "./write";

export type StoreImageOutcome =
  /** `previous` is the override file this replaced (delete it after the commit); `companyImage` is the product's own path, which shows once the override is cleared. */
  | { status: "saved"; previous: string | null; companyImage: string | null }
  | { status: "not-found" }
  | { status: "standalone" };

/** `path` null clears the override. A standalone store has no override: its product's image is its own. */
export async function setStoreImage(storeId: string, productId: string, path: string | null): Promise<StoreImageOutcome> {
  if ((await companyOfStoreCatalog(storeId)) === null) return { status: "standalone" };
  const outcome = await attempt(async () => {
    const [before] = await withStore(storeId, [
      db
        .select({ previous: storeProducts.imageOverride, companyImage: products.imagePath })
        .from(storeProducts)
        .innerJoin(products, eq(products.id, storeProducts.productId))
        .where(and(eq(storeProducts.storeId, storeId), eq(storeProducts.productId, productId))),
      guarded(
        db
          .update(storeProducts)
          .set({ imageOverride: path, updatedAt: new Date() })
          .where(and(eq(storeProducts.storeId, storeId), eq(storeProducts.productId, productId)))
          .returning({ id: storeProducts.productId }),
        "product",
      ),
    ] as const);
    return { status: "saved" as const, previous: before[0]?.previous ?? null, companyImage: before[0]?.companyImage ?? null };
  });
  // No carried row to guard means no such product here.
  return outcome.status === "saved" ? outcome : { status: "not-found" };
}
