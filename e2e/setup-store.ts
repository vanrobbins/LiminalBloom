// Helpers for setup.spec.ts (0.8.9): a store of its own (the sign-up's, from account-store.ts) filled in step by step, straight in the
// development database as the owner, as map-store.ts does. clearAccounts / clearCompanies remove the people and their stores.

import { randomUUID } from "node:crypto";

import { sql } from "./map-store";

/** The outline and one zone: the "Draw the store and its zones" step is done. */
export async function seedMap(store: string): Promise<void> {
  const db = sql();
  const outline = JSON.stringify([{ x: 0, y: 0 }, { x: 480, y: 0 }, { x: 480, y: 360 }, { x: 0, y: 360 }]);
  const zone = JSON.stringify([{ x: 0, y: 0 }, { x: 240, y: 0 }, { x: 240, y: 180 }, { x: 0, y: 180 }]);
  await db`insert into store_layouts (store_id, outline) values (${store}, ${outline}::jsonb) on conflict do nothing`;
  await db`insert into zones (id, store_id, name, type, color, points) values (${randomUUID()}, ${store}, 'Front tables', 'display', 'zone-1', ${zone}::jsonb)`;
}

/** Table 1 with its top face: the "Add fixtures" step is done, and the planogram step names it. */
export async function seedTable(store: string): Promise<string> {
  const db = sql();
  const table = randomUUID();
  await db`insert into fixtures (id, store_id, type, name, x, y, width, depth) values (${table}, ${store}, 'table', 'Table 1', 360, 100, 72, 36)`;
  await db`insert into fixture_faces (id, store_id, fixture_id, side, grid_columns, grid_rows) values (${randomUUID()}, ${store}, ${table}, 'top', 12, 3)`;
  return table;
}

/** Publishes an empty first version of the fixture's planogram: the "Publish the first planogram" step is done. */
export async function publishFirst(store: string, fixtureId: string): Promise<void> {
  const db = sql();
  const [plan] = await db`insert into planograms (id, store_id, fixture_id, has_draft, published_version) values (${randomUUID()}, ${store}, ${fixtureId}, false, 1) returning id`;
  await db`insert into planogram_versions (store_id, planogram_id, number, published_by_name, placements) values (${store}, ${plan.id}, 1, 'Acct Tester', '[]'::jsonb)`;
}

/** Moves an account that belongs to the store to a built-in role (the creator starts as Store Manager). */
export async function setRole(email: string, store: string, builtin: "store_manager" | "vm_worker"): Promise<void> {
  const db = sql();
  const [role] = await db`select id from role_definitions where store_id = ${store} and builtin = ${builtin}`;
  await db`update member set role_id = ${role.id} where organization_id = ${store} and user_id = (select id from "user" where email = ${email})`;
}

/** How many steps of the store are skipped, read straight from the table. */
export async function skipCount(store: string): Promise<number> {
  const [row] = await sql()`select count(*)::int as n from store_setup_skips where store_id = ${store}`;
  return Number(row.n);
}
