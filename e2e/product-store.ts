// Known products in the test account's home store for the search and library
// tests. Written as the owner, which row-level security does not restrict,
// like map-store.ts. Run seedLayout() first: the location needs Table 1.

import { addProduct, catalogOf, dropCategories, sql, storeId } from "./map-store";
import { HOME_STORE } from "./test-account";

const homeStoreId = () => storeId(HOME_STORE);

export async function seedCatalog(): Promise<void> {
  const db = sql();
  const store = await homeStoreId();
  // Categories take their products, and products their places.
  const catalog = await catalogOf(store);
  await dropCategories(store, "E2E %");
  const [pants] = await db`insert into product_categories (catalog_id, name, side_hung_columns, folded_columns) values (${catalog}, 'E2E Pants', 2, 4) returning id`;
  // Tees carry a size range that the Pocket Tee inherits (Week 6.5 spec §3.4).
  const [tees] = await db`insert into product_categories (catalog_id, name, side_hung_columns, folded_columns, size_range) values (${catalog}, 'E2E Tees', 2, 4, 'XS–XL') returning id`;
  const pantId = await addProduct(store, { name: "E2E High-Rise Pant", styleNumber: "E2E-HRP-01", categoryId: pants.id, color: "Black", sizeRange: "0–14" });
  await addProduct(store, { name: "E2E Pocket Tee", styleNumber: "E2E-PT-01", categoryId: tees.id, color: "Navy" });
  const [face] = await db`
    select ff.id from fixture_faces ff join fixtures f on f.id = ff.fixture_id
    where f.store_id = ${store} and f.name = 'Table 1' and ff.side = 'top'`;
  await db`
    insert into product_locations (store_id, product_id, presentation, face_id, col, row, col_span, row_span)
    values (${store}, ${pantId}, 'folded', ${face.id}, 0, 0, 4, 2)`;
}

/**
 * Adds `E2E Card 1..count` to the library, enough to fill a row of cards on any
 * screen. Run seedCatalog() first, which removes them again (they sit in an
 * `E2E ` category).
 */
export async function seedCardProducts(count = 6): Promise<void> {
  const db = sql();
  const store = await homeStoreId();
  const [cards] = await db`insert into product_categories (catalog_id, name) values (${await catalogOf(store)}, 'E2E Cards') returning id`;
  for (let n = 1; n <= count; n++) {
    await addProduct(store, { name: `E2E Card ${n}`, styleNumber: `E2E-CARD-${n}`, categoryId: cards.id, color: "Sand" });
  }
}

/** Puts the E2E products back to in stock, for a test that changed one. */
export async function resetE2eStatus(): Promise<void> {
  const store = await homeStoreId();
  await sql()`update store_products set status = 'in_stock' where store_id = ${store} and product_id in (select id from products where catalog_id = ${await catalogOf(store)} and style_number like 'E2E-%')`;
}

/**
 * Gives the seeded pant a photo path, so its tile draws an <img>. Nothing is in
 * Blob at that path: stub `/api/images/**` in the test (page.route).
 */
export async function givePantAPhoto(): Promise<void> {
  const store = await homeStoreId();
  await sql()`update products set image_path = 'e2e/pant.png' where catalog_id = ${await catalogOf(store)} and name = 'E2E High-Rise Pant'`;
}
