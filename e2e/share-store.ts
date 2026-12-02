// Helpers for share.spec.ts (0.7.6): the worker's own store with Table 1 published (quick-adjust-store.ts) and the pant
// given a real photo in the development Blob store (the public page's image route reads it from there), a reader of the
// share links, and a way to make the worker's second store the active one. Rows go straight to the development
// database as the owner, like print-store.ts.

import { randomUUID } from "node:crypto";

import { del, put } from "@vercel/blob";

import { catalogOf, sql, storeId } from "./map-store";
import { seedAdjustable, type AdjustSeed } from "./quick-adjust-store";
import { HOME_STORE } from "./test-account";

// A 1x1 PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
// A fresh path for each seed: Blob answers 404 for a while when a path is deleted and put again.
const made: string[] = [];

/** Table 1 published with the pant on it, and the pant's photo in Blob. */
export async function seedShareable(): Promise<AdjustSeed> {
  const seed = await seedAdjustable();
  const path = `e2e/share-${randomUUID()}.png`;
  made.push(path);
  await put(path, PNG, { access: "private", contentType: "image/png", addRandomSuffix: false, allowOverwrite: true, token: process.env.BLOB_READ_WRITE_TOKEN });
  await sql()`update products set image_path = ${path} where catalog_id = ${await catalogOf(seed.store)} and style_number in ('E2E-HRP-01', 'E2E-SP-01')`;
  return seed;
}

/** Removes every link of the home store (the layout reset takes the planogram, and its links with it). */
export async function cleanShare(): Promise<void> {
  const store = await storeId(HOME_STORE);
  await sql()`delete from planogram_share_links where store_id = ${store}`;
}

/** Removes the photos, once at the end. */
export async function removeSharePhoto(): Promise<void> {
  await del(made.splice(0), { token: process.env.BLOB_READ_WRITE_TOKEN }).catch(() => {});
}

/** The links of a store by state, as the database has them: "active" or "off". */
export async function linkStates(store: string): Promise<string[]> {
  const rows = await sql()`select case when turned_off_at is null then 'active' else 'off' end as s from planogram_share_links where store_id = ${store} order by created_at`;
  return rows.map((r) => String(r.s));
}
