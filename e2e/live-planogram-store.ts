// Helpers for live-planogram.spec.ts: a store of its own (made by the first person's sign-up) with Table 1 and the
// E2E products, written straight to the development database as the owner, as map-store.ts does. The two people are
// disposable @example.test accounts (account-store.ts); clearAccounts removes them and the store.

import { randomUUID } from "node:crypto";

import { sql } from "./map-store";

/** The store an account belongs to, by the account's email. */
export async function storeOf(email: string): Promise<string> {
  const rows = await sql()`select m.organization_id as id from member m join "user" u on u.id = m.user_id where u.email = ${email} limit 1`;
  const id = rows[0]?.id;
  if (typeof id !== "string") throw new Error(`No store for ${email}.`);
  return id;
}

/** Table 1 (6 ft by 3 ft, 12 by 3 half-foot cells) with the pant on it at 0-2 ft, and a Pocket Tee in the library. */
export async function seedLiveStore(store: string): Promise<void> {
  const db = sql();
  const table = randomUUID();
  const outline = JSON.stringify([{ x: 0, y: 0 }, { x: 480, y: 0 }, { x: 480, y: 360 }, { x: 0, y: 360 }]);
  await db`insert into store_layouts (store_id, outline) values (${store}, ${outline}::jsonb) on conflict do nothing`;
  await db`insert into fixtures (id, store_id, type, name, x, y, width, depth) values (${table}, ${store}, 'table', 'Table 1', 360, 100, 72, 36)`;
  const face = randomUUID();
  await db`insert into fixture_faces (id, store_id, fixture_id, side, grid_columns, grid_rows) values (${face}, ${store}, ${table}, 'top', 12, 3)`;
  const [pants] = await db`insert into product_categories (store_id, name, side_hung_columns, folded_columns) values (${store}, 'E2E Pants', 2, 4) returning id`;
  const [tees] = await db`insert into product_categories (store_id, name, side_hung_columns, folded_columns, size_range) values (${store}, 'E2E Tees', 2, 4, 'XS–XL') returning id`;
  const [pant] = await db`
    insert into products (store_id, name, style_number, category_id, color, size_range)
    values (${store}, 'E2E High-Rise Pant', 'E2E-HRP-01', ${pants.id}, 'Black', '0–14') returning id`;
  await db`insert into products (store_id, name, style_number, category_id, color) values (${store}, 'E2E Pocket Tee', 'E2E-PT-01', ${tees.id}, 'Navy')`;
  await db`
    insert into product_locations (store_id, product_id, presentation, face_id, col, row, col_span, row_span)
    values (${store}, ${pant.id}, 'folded', ${face}, 0, 0, 4, 2)`;
}
