// Puts the test account's home store layout into a known state before each
// map test. Talks to the development database directly, as the owner, which
// row-level security does not restrict, because setup is not what is being tested.

import { randomUUID } from "node:crypto";

import { neon } from "@neondatabase/serverless";
import { config } from "dotenv";

import { HOME_STORE, TEST_ACCOUNT } from "./test-account";

config({ path: ".env.local" });

export function sql() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (.env.local).");
  return neon(url);
}

export async function storeId(name: string): Promise<string> {
  const rows = await sql()`
    select o.id from organization o
    join member m on m.organization_id = o.id
    join "user" u on u.id = m.user_id
    where u.email = ${TEST_ACCOUNT.email} and o.name = ${name}
    limit 1`;
  const id = rows[0]?.id;
  if (typeof id !== "string") throw new Error(`No store called ${name} for ${TEST_ACCOUNT.email}.`);
  return id;
}

/** The catalog a store reads (0.7.3): products and categories belong to it, and a store carries products through store_products. Creation always makes it, so a store without one is a regression to report. */
export async function catalogOf(store: string): Promise<string> {
  const db = sql();
  const [row] = await db`select catalog_id as id from store_catalogs where store_id = ${store}`;
  if (!row) throw new Error(`Store ${store} has no catalog: the creation hook did not run`);
  return String(row.id);
}

/**
 * Inserts a product into the store's catalog and carries it in the store (status in_stock), returning its id.
 */
export async function addProduct(
  store: string,
  p: { name: string; styleNumber: string; categoryId: string; color: string; sizeRange?: string },
): Promise<string> {
  const db = sql();
  const catalog = await catalogOf(store);
  const [row] = await db`
    with p as (
      insert into products (catalog_id, name, style_number, category_id, color, size_range)
      values (${catalog}, ${p.name}, ${p.styleNumber}, ${p.categoryId}, ${p.color}, ${p.sizeRange ?? null}) returning id
    )
    insert into store_products (store_id, catalog_id, product_id) select ${store}, ${catalog}, id from p returning product_id as id`;
  return String(row.id);
}

/** Deletes the store's categories whose name matches (SQL like), with their products: places go first, as they restrict the carried row. */
export async function dropCategories(store: string, nameLike: string): Promise<void> {
  const db = sql();
  const catalog = await catalogOf(store);
  const found = await db`select p.id from products p join product_categories c on c.id = p.category_id where c.catalog_id = ${catalog} and c.name like ${nameLike}`;
  const list = found.map((r) => String(r.id));
  if (list.length > 0) {
    await db`delete from product_locations where store_id = ${store} and product_id = any(${list})`;
    await db`delete from planogram_placements where store_id = ${store} and product_id = any(${list})`;
    await db`delete from planogram_adjustment_changes where store_id = ${store} and (target_product_id = any(${list}) or replacement_product_id = any(${list}))`;
  }
  await db`delete from product_categories where catalog_id = ${catalog} and name like ${nameLike}`;
}

export async function resetLayout(storeName: string = HOME_STORE): Promise<void> {
  const db = sql();
  const store = await storeId(storeName);
  // Faces and table sets go with their fixtures (cascade); runs are cleared after.
  await db`delete from fixtures where store_id = ${store}`;
  await db`delete from frame_runs where store_id = ${store}`;
  await db`delete from zones where store_id = ${store}`;
  await db`delete from entrances where store_id = ${store}`;
  await db`delete from store_layouts where store_id = ${store}`;
}

// Faces are half-foot columns (DECISIONS 10-12): Table 1 is 6 ft × 3 ft.
export async function seedLayout(): Promise<void> {
  await resetLayout();
  const db = sql();
  const store = await storeId(HOME_STORE);
  const outline = JSON.stringify([{ x: 0, y: 0 }, { x: 480, y: 0 }, { x: 480, y: 360 }, { x: 0, y: 360 }]);
  const zone = JSON.stringify([{ x: 0, y: 0 }, { x: 240, y: 0 }, { x: 240, y: 180 }, { x: 0, y: 180 }]);
  const table = randomUUID();
  await db`insert into store_layouts (store_id, outline) values (${store}, ${outline}::jsonb)`;
  await db`insert into zones (id, store_id, name, type, color, points) values (${randomUUID()}, ${store}, 'Front tables', 'display', 'zone-1', ${zone}::jsonb)`;
  await db`insert into fixtures (id, store_id, type, name, x, y, width, depth) values (${table}, ${store}, 'table', 'Table 1', 360, 100, 72, 36)`;
  await db`insert into fixture_faces (id, store_id, fixture_id, side, grid_columns, grid_rows) values (${randomUUID()}, ${store}, ${table}, 'top', 12, 3)`;
}

/** Makes the home store this worker's active store again, on every session it has. */
export async function backToHomeStore(): Promise<void> {
  const db = sql();
  const store = await storeId(HOME_STORE);
  await db`update session set active_organization_id = ${store}
    where user_id = (select id from "user" where email = ${TEST_ACCOUNT.email})`;
  await db`update "user" set last_active_store_id = ${store} where email = ${TEST_ACCOUNT.email}`;
}

/** Puts the home store back on Pacific time after a test changed it. */
export async function resetStoreZone(): Promise<void> {
  const store = await storeId(HOME_STORE);
  await sql()`insert into store_settings (store_id, timezone) values (${store}, 'America/Los_Angeles')
    on conflict (store_id) do update set timezone = excluded.timezone, version = store_settings.version + 1`;
}

/** What a store's layout holds, for checking that a refused save wrote nothing. */
export async function layoutCounts(storeName: string): Promise<{ fixtures: number; table1X: number | null }> {
  const db = sql();
  const rows = await db`
    select f.name, f.x from fixtures f
    join organization o on o.id = f.store_id
    join member m on m.organization_id = o.id
    join "user" u on u.id = m.user_id
    where u.email = ${TEST_ACCOUNT.email} and o.name = ${storeName}`;
  const table = rows.find((row) => row.name === "Table 1");
  return { fixtures: rows.length, table1X: table ? Number(table.x) : null };
}

/** Attaches a lower table to the seeded Table 1, making it a table set. Run after seedLayout. */
export async function seedTableSet(): Promise<{ upperId: string; lowerId: string }> {
  const db = sql();
  const store = await storeId(HOME_STORE);
  const rows = await db`select id from fixtures where store_id = ${store} and name = 'Table 1' limit 1`;
  const upperId = rows[0]?.id;
  if (typeof upperId !== "string") throw new Error("Seed the layout before the table set.");
  const set = randomUUID();
  const lowerId = randomUUID();
  await db`insert into table_sets (id, store_id, upper_fixture_id) values (${set}, ${store}, ${upperId})`;
  await db`insert into fixtures (id, store_id, type, name, x, y, width, depth, table_set_id, set_side) values (${lowerId}, ${store}, 'table', 'Lower 1', 360, 140, 72, 36, ${set}, 'front')`;
  await db`insert into fixture_faces (id, store_id, fixture_id, side, grid_columns, grid_rows) values (${randomUUID()}, ${store}, ${lowerId}, 'top', 12, 3)`;
  return { upperId, lowerId };
}

/** A rack with a front and a back, for face switching. Seed the layout first. */
export async function seedRack(name = "Rack 1"): Promise<{ rackId: string }> {
  const db = sql();
  const store = await storeId(HOME_STORE);
  const rackId = randomUUID();
  await db`insert into fixtures (id, store_id, type, name, x, y, width, depth, height) values (${rackId}, ${store}, 'rack', ${name}, 120, 260, 48, 24, 54)`;
  for (const side of ["front", "back"]) {
    await db`insert into fixture_faces (id, store_id, fixture_id, side, grid_columns, grid_rows) values (${randomUUID()}, ${store}, ${rackId}, ${side}, 8, 3)`;
  }
  return { rackId };
}

/** A wall bay on its own, 24 in deep. Seed the layout first. */
export async function seedWallBay(name: string, x: number, y: number, rotation = 0, width = 48): Promise<{ bayId: string }> {
  const db = sql();
  const store = await storeId(HOME_STORE);
  const id = randomUUID();
  await db`insert into fixtures (id, store_id, type, name, x, y, width, depth, rotation, height) values (${id}, ${store}, 'wall_bay', ${name}, ${x}, ${y}, ${width}, 24, ${rotation}, 84)`;
  await db`insert into fixture_faces (id, store_id, fixture_id, side, grid_columns, grid_rows) values (${randomUUID()}, ${store}, ${id}, 'front', ${width / 6}, 3)`;
  return { bayId: id };
}

/** A frame rack on its own, for dragging up to a run. */
export async function seedLoneRack(name: string, x: number, y: number): Promise<void> {
  const db = sql();
  const store = await storeId(HOME_STORE);
  const id = randomUUID();
  await db`insert into fixtures (id, store_id, type, name, x, y, width, depth, height) values (${id}, ${store}, 'frame_rack', ${name}, ${x}, ${y}, 48, 24, 60)`;
  await db`insert into fixture_faces (id, store_id, fixture_id, side, grid_columns, grid_rows) values (${randomUUID()}, ${store}, ${id}, 'front', 8, 1)`;
}

/**
 * A run of two racks that keep their own names; the run takes the anchor's, as the migration backfills it. Two racks (or, with `type: "wall_bay"`, two bays) joined straight into a run, the first name the anchor. `rows` are the
 * faces' levels: a frame rack has one rail, so only bays may differ. Seed the layout first.
 */
export async function seedFrameRun(names: [string, string] = ["Frame A1", "Frame A2"], x = 300, rows: [number, number] = [1, 1], type: "frame_rack" | "wall_bay" = "frame_rack"): Promise<{ anchorId: string; secondId: string }> {
  const runName = names[0];
  const db = sql();
  const store = await storeId(HOME_STORE);
  const runId = randomUUID();
  const anchorId = randomUUID();
  const secondId = randomUUID();
  const height = type === "wall_bay" ? 84 : 60;
  await db`insert into frame_runs (id, store_id, name) values (${runId}, ${store}, ${runName})`;
  await db`insert into fixtures (id, store_id, type, name, x, y, width, depth, height, run_id, run_index) values (${anchorId}, ${store}, ${type}, ${names[0]}, ${x}, 260, 48, 24, ${height}, ${runId}, 0)`;
  await db`insert into fixtures (id, store_id, type, name, x, y, width, depth, height, run_id, run_index) values (${secondId}, ${store}, ${type}, ${names[1]}, ${x + 48}, 260, 48, 24, ${height}, ${runId}, 1)`;
  for (const [i, id] of [anchorId, secondId].entries()) {
    await db`insert into fixture_faces (id, store_id, fixture_id, side, grid_columns, grid_rows) values (${randomUUID()}, ${store}, ${id}, 'front', 8, ${rows[i]})`;
  }
  return { anchorId, secondId };
}
