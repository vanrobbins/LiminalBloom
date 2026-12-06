// Helpers for auto-build.spec.ts (0.8.8): a store of its own (the sign-up's) with a table set (12 by 3 cells a face, folded only), a run of two
// frame racks (8 by 1, hanging only) with two hung products on the floor, and six products named "ABX ...". Written straight to the development
// database as the owner, as live-planogram-store.ts does; clearAccounts removes the people and the store.

import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";

import { expect, hydrated } from "./fixtures";
import { addProduct, catalogOf, sql } from "./map-store";

export const GOOD_KEY = "sk-ant-fake-good-e2e-0123456789";
export const PRODUCTS = ["ABX Crew Sweater", "ABX Cable Knit", "ABX Rib Tee", "ABX Henley", "ABX Oxford Shirt", "ABX Linen Pant"] as const;

export type AutoBuildSeed = { store: string; setName: string; runName: string; hungOnFloor: [string, string] };

export async function seedAutoBuildStore(store: string): Promise<AutoBuildSeed> {
  const db = sql();
  const outline = JSON.stringify([{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 400 }, { x: 0, y: 400 }]);
  await db`insert into store_layouts (store_id, outline) values (${store}, ${outline}::jsonb) on conflict do nothing`;

  // A table set: the upper table owns the planogram, the lower one joins it.
  const upper = randomUUID();
  const lower = randomUUID();
  const set = randomUUID();
  await db`insert into fixtures (id, store_id, type, name, x, y, width, depth) values (${upper}, ${store}, 'table', 'ABX Set', 360, 100, 72, 36)`;
  await db`insert into table_sets (id, store_id, upper_fixture_id) values (${set}, ${store}, ${upper})`;
  await db`insert into fixtures (id, store_id, type, name, x, y, width, depth, table_set_id, set_side) values (${lower}, ${store}, 'table', 'ABX Lower', 360, 140, 72, 36, ${set}, 'front')`;
  for (const id of [upper, lower]) await db`insert into fixture_faces (id, store_id, fixture_id, side, grid_columns, grid_rows) values (${randomUUID()}, ${store}, ${id}, 'top', 12, 3)`;

  // A run of two frame racks, one rail each.
  const run = randomUUID();
  const racks = [randomUUID(), randomUUID()];
  const rackFaces = [randomUUID(), randomUUID()];
  await db`insert into frame_runs (id, store_id, name) values (${run}, ${store}, 'ABX Frames')`;
  for (const [i, id] of racks.entries()) {
    await db`insert into fixtures (id, store_id, type, name, x, y, width, depth, height, run_id, run_index) values (${id}, ${store}, 'frame_rack', ${`ABX Frame ${i + 1}`}, ${100 + i * 48}, 260, 48, 24, 60, ${run}, ${i})`;
    await db`insert into fixture_faces (id, store_id, fixture_id, side, grid_columns, grid_rows) values (${rackFaces[i]}, ${store}, ${id}, 'front', 8, 1)`;
  }

  const catalog = await catalogOf(store);
  const [knits] = await db`insert into product_categories (catalog_id, name, side_hung_columns, folded_columns) values (${catalog}, 'ABX Knits', 2, 4) returning id`;
  const ids: string[] = [];
  for (const [i, name] of PRODUCTS.entries()) ids.push(await addProduct(store, { name, styleNumber: `ABX-${i + 1}`, categoryId: knits.id, color: ["Oat", "Navy", "White", "Grey", "Blue", "Sand"][i] }));
  // What is on the floor on the frame run, so its draft starts with two hung tiles Rearrange can replace.
  for (const [i, id] of ids.slice(0, 2).entries()) {
    await db`insert into product_locations (store_id, product_id, presentation, face_id, col, row, col_span, row_span) values (${store}, ${id}, 'side_hung', ${rackFaces[0]}, ${i * 2}, 0, 2, 1)`;
  }
  return { store, setName: "ABX Set", runName: "ABX Frames", hungOnFloor: [PRODUCTS[0], PRODUCTS[1]] };
}

/** Connects the store's AI on the Store page with the fake provider's good key (ai-connection.spec.ts does the same, step by step). */
export async function connectAi(page: Page) {
  await page.goto("/store");
  await hydrated(page);
  const card = page.getByRole("region", { name: "AI connection" });
  await card.getByLabel("API key").fill(GOOD_KEY);
  await card.getByRole("button", { name: "Test connection" }).click();
  await expect(card.getByText("Connected. Pick a model.")).toBeVisible();
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card).toContainText("key ••••6789");
}

/** Connects AI unless the store already is, so a test that needs it can run alone. */
export async function ensureAi(page: Page) {
  await page.goto("/store");
  await hydrated(page);
  const card = page.getByRole("region", { name: "AI connection" });
  if (await card.getByText("key ••••6789").isVisible()) return;
  await connectAi(page);
}

/** Today's ask on this store: how many requests it has logged as Auto-Build, and what they ended as. */
export async function buildLog(store: string): Promise<string[]> {
  const rows = await sql()`select outcome from ai_requests where store_id = ${store} and purpose = 'auto_build' order by started_at`;
  return rows.map((r) => String(r.outcome));
}

/** Sets the per-person daily limit on the stored connection. */
export async function setDailyCap(store: string, cap: number | null) {
  await sql()`update store_ai_connections set daily_cap = ${cap} where store_id = ${store}`;
}
