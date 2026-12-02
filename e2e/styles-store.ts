// Styles and colorways for the styles specs (0.7.4, V3): products written by SQL where the screens are not what is being
// tested. A store's own catalog (the test account) and a company's catalog each get two or three colorways of one style.

import { catalogOf, sql, storeId } from "./map-store";
import { HOME_STORE } from "./test-account";

export const PANT = "E2E High-Rise Pant";

/** Removes the styles the specs made (a style's products go with their category; the empty style stays unless dropped here). */
export async function dropE2eStyles(): Promise<void> {
  await sql()`delete from product_styles where name like 'E2E %'`;
}

/**
 * The seeded pant (Black, at Table 1) plus an Olive colorway of it in the same category, carried and not placed, sold out.
 * Run seedCatalog() first. Both are ungrouped: the spec groups them through the product form.
 */
export async function seedColorwayPair(): Promise<{ pantId: string; oliveId: string }> {
  const db = sql();
  await dropE2eStyles();
  const store = await storeId(HOME_STORE);
  const catalog = await catalogOf(store);
  const [pant] = await db`select id, category_id from products where catalog_id = ${catalog} and name = ${PANT}`;
  const [olive] = await db`
    insert into products (catalog_id, name, style_number, category_id, color, swatch)
    values (${catalog}, ${PANT}, 'E2E-HRP-02', ${pant.category_id}, 'Olive', '#6b7a3a') returning id`;
  await db`insert into store_products (store_id, catalog_id, product_id, status) values (${store}, ${catalog}, ${olive.id}, 'sold_out')`;
  return { pantId: String(pant.id), oliveId: String(olive.id) };
}

/**
 * A style in the company's catalog with one colorway per colour, in order; `carriedBy` is the store that carries the
 * first of them (the others are carried nowhere). Returns the product ids in order.
 */
export async function addCompanyStyle(company: string, p: { name: string; categoryId: string; colors: string[]; carriedBy: string }): Promise<string[]> {
  const db = sql();
  const [catalog] = await db`select c.id from catalogs c join companies co on co.id = c.company_id where co.name = ${company}`;
  const [style] = await db`insert into product_styles (catalog_id, name) values (${catalog.id}, ${p.name}) returning id`;
  const ids: string[] = [];
  for (const [position, color] of p.colors.entries()) {
    const [row] = await db`
      insert into products (catalog_id, name, category_id, color, style_id, colorway_position)
      values (${catalog.id}, ${p.name}, ${p.categoryId}, ${color}, ${style.id}, ${position}) returning id`;
    ids.push(String(row.id));
  }
  await db`insert into store_products (store_id, catalog_id, product_id) select o.id, ${catalog.id}, ${ids[0]} from organization o where o.name = ${p.carriedBy}`;
  return ids;
}

/** A store carries one colorway of a company's style (idempotent), as the store's own Carry would. */
export async function carryColorway(storeName: string, productName: string, color: string): Promise<void> {
  await sql()`
    insert into store_products (store_id, catalog_id, product_id)
    select o.id, p.catalog_id, p.id from organization o, products p
    where o.name = ${storeName} and p.name = ${productName} and p.color = ${color}
    on conflict (store_id, product_id) do nothing`;
}

/** The colours of a style's colorways a store carries, by name of the style. */
export async function carriedColors(storeName: string, productName: string): Promise<string[]> {
  const rows = await sql()`
    select p.color from store_products sp join organization o on o.id = sp.store_id join products p on p.id = sp.product_id
    where o.name = ${storeName} and p.name = ${productName} order by p.colorway_position, p.color`;
  return rows.map((r) => String(r.color));
}
