// Product images in the private Blob store (spec §5.4–5.5). Every path sits
// under the store's own prefix, and nothing here hands out a URL: images are
// only ever read back through /api/images/[productId], which checks the store.

import "server-only";

import { randomUUID } from "node:crypto";

import { BlobNotFoundError, del, get, head, list, put } from "@vercel/blob";

import { optionalEnv } from "@/lib/env";

// Locally the dev store's token; on Vercel the connected store's, scoped per
// environment (prod store → Production, dev token → Preview). One name, one
// value per environment. See docs/DECISIONS.md, 2026-10-12.
const token = () => optionalEnv("BLOB_READ_WRITE_TOKEN");

/** A store's own image for a carried product of its company's catalog (0.7.3 spec §5). */
export function overridePath(storeId: string, productId: string, extension: string): string {
  return `stores/${storeId}/overrides/${productId}-${randomUUID().slice(0, 8)}.${extension}`;
}

/** A company catalog product's image, from /company/catalog (0.7.3 spec §5). */
export function catalogImagePath(catalogId: string, productId: string, extension: string): string {
  return `catalogs/${catalogId}/products/${productId}-${randomUUID().slice(0, 8)}.${extension}`;
}

export async function putImage(path: string, body: Buffer | string, contentType: string): Promise<void> {
  await put(path, body, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true, token: token() });
}

export function getImage(path: string, ifNoneMatch?: string) {
  return get(path, { access: "private", ifNoneMatch, token: token() });
}

export async function imageExists(path: string): Promise<boolean> {
  try {
    await head(path, { token: token() });
    return true;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return false;
    throw error;
  }
}

export async function deleteImages(paths: readonly string[]): Promise<void> {
  if (paths.length > 0) await del([...paths], { token: token() });
}

/** For cleanups after the database has committed: an orphaned file is harmless, a failed save is not. */
export async function deleteImagesQuietly(paths: readonly string[]): Promise<void> {
  try {
    await deleteImages(paths);
  } catch (error) {
    console.warn("Could not delete product images", paths, error);
  }
}

/**
 * After a store is removed: its own prefix (overrides, and images from before uploads moved to the catalog), and
 * a standalone store's catalog prefix, which the store's delete cascades to. A company store passes no catalog,
 * since the company catalog outlives it. Quiet, like the other cleanups: the store is already gone.
 */
export async function deleteStoreImagesQuietly(storeId: string, catalogId: string | null): Promise<void> {
  for (const prefix of [`stores/${storeId}/`, ...(catalogId ? [`catalogs/${catalogId}/`] : [])]) {
    try {
      await deleteImages(withoutSeedImages(await listImages(prefix)));
    } catch (error) {
      console.warn("Could not delete a removed store's images", prefix, error);
    }
  }
}

export async function listImages(prefix: string): Promise<string[]> {
  const paths: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor, token: token() });
    paths.push(...page.blobs.map((b) => b.pathname));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return paths;
}

// Seed images are content-hashed and shared by every product with the same
// look, so a user's cleanup must never delete them; the seed run removes the
// ones nothing references.
export function withoutSeedImages(paths: readonly string[]): string[] {
  return paths.filter((path) => !(path.split("/").pop() ?? "").startsWith("seed-"));
}
