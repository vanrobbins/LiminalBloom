// What a deleted store leaves outside the database (0.8.10 spec §4.2 step 3, §4.5): images under `stores/<id>/` (and the standalone
// store's own `catalogs/<id>/`), and its realtime rooms. Best-effort after commit; `store_deletions.cleanup_*` records the outcome
// and the sweep retries. A step that fails leaves the row unclean with one more try; it never throws to the caller.

import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { storeDeletions } from "@/db/schema";
import { deleteImages, listImages, withoutSeedImages } from "@/lib/products/images";

import { purgeRooms } from "./purge-rooms";

type Purge = (rooms: readonly string[]) => Promise<boolean>;

/** True when every image under the store's prefixes is gone (seed images are shared and stay). Throws on a Blob error. */
async function deleteImagesOf(storeId: string, catalogId: string | null): Promise<void> {
  for (const prefix of [`stores/${storeId}/`, ...(catalogId ? [`catalogs/${catalogId}/`] : [])]) await deleteImages(withoutSeedImages(await listImages(prefix)));
}

/** Cleans one deletion's images and rooms. True when it is now clean (or already was). */
export async function cleanStoreLeftovers(deletionId: string, purge: Purge = purgeRooms): Promise<boolean> {
  const [row] = await db.select().from(storeDeletions).where(eq(storeDeletions.id, deletionId));
  if (!row) return false;
  if (row.cleanupDoneAt) return true;
  let clean = false;
  try {
    await deleteImagesOf(row.storeId, row.catalogId);
    clean = await purge(row.rooms);
  } catch (error) {
    console.warn("Could not clean a deleted store's images", row.storeId, error);
  }
  await db
    .update(storeDeletions)
    .set(clean ? { cleanupDoneAt: new Date() } : { cleanupTries: sql`${storeDeletions.cleanupTries} + 1` })
    .where(and(eq(storeDeletions.id, deletionId), isNull(storeDeletions.cleanupDoneAt)));
  return clean;
}
