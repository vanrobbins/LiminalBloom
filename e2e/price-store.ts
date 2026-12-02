// Helpers for price.spec.ts (0.7.7): product prices read or written straight in the development database as the
// owner, like print-store.ts. The published Table 1 itself comes from quick-adjust-store.ts.

import { catalogOf, sql, storeId } from "./map-store";
import { HOME_STORE } from "./test-account";

export const PANT_STYLE = "E2E-HRP-01";
export const TEE_STYLE = "E2E-PT-01";

/** The id of the home store's product with this style number. */
export async function productIdOf(styleNumber: string): Promise<string> {
  const store = await storeId(HOME_STORE);
  const [row] = await sql()`select id from products where catalog_id = ${await catalogOf(store)} and style_number = ${styleNumber}`;
  return String(row.id);
}

/** Sets a price in whole cents straight in the database (null clears it). */
export async function setPriceCents(styleNumber: string, cents: number | null): Promise<void> {
  const store = await storeId(HOME_STORE);
  await sql()`update products set price_cents = ${cents} where catalog_id = ${await catalogOf(store)} and style_number = ${styleNumber}`;
}

/** The price a product holds now, in cents, as the database has it. */
export async function priceCentsOf(styleNumber: string): Promise<number | null> {
  const store = await storeId(HOME_STORE);
  const [row] = await sql()`select price_cents from products where catalog_id = ${await catalogOf(store)} and style_number = ${styleNumber}`;
  return row.price_cents == null ? null : Number(row.price_cents);
}
