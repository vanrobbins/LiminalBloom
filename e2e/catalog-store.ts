// A company with two regions for the shared catalog spec (0.7.3, C9): North holds store 1, South store 2. People
// are real sign-ups (company-store.ts) given their roles straight in the development database, like the company
// specs; the products and places are written by SQL where the screens are not what is being tested.

import { randomUUID } from "node:crypto";

import type { Browser, BrowserContext, Page, TestInfo } from "@playwright/test";

import { addRegionAndStore, grantCompanyRole, joinStore, newEmail, newGuest, signUpOwnerWithStore, signUpPlain } from "./company-store";
import { sql } from "./map-store";

export { clearCompanies } from "./company-store";

export type Person = { context: BrowserContext; page: Page };
export type CatalogPeople = Record<"owner" | "admin" | "regional" | "manager1" | "manager2" | "clerk", Person>;

/** Region North holds store 1, region South store 2. */
export type CatalogNames = { company: string; store1: string; store2: string };

/** Makes the active store of the account this one, on every session it has, as signing in to it would. */
async function enterStore(email: string, storeName: string) {
  const db = sql();
  await db`update session set active_organization_id = (select id from organization where name = ${storeName}) where user_id = (select id from "user" where email = ${email})`;
  await db`update "user" set last_active_store_id = (select id from organization where name = ${storeName}) where email = ${email}`;
}

/** Store 1 was signed up with a catalog of its own; it reads the company's from here on, as a store added to a company does (store-add.ts). */
export async function joinCompanyCatalog(storeName: string, company: string) {
  const db = sql();
  await db`update store_catalogs set catalog_id = (select c.id from catalogs c join companies co on co.id = c.company_id where co.name = ${company}) where store_id = (select id from organization where name = ${storeName})`;
  await db`delete from catalogs where store_id = (select id from organization where name = ${storeName})`;
}

/**
 * The company and everyone in it, each in a browser of their own: the owner makes it (store 1 in North, store 2 in
 * South); a Corporate Admin and a Regional Manager of North sit in store 1 (a company person needs a store for the
 * app shell); a Store Manager in each store; a Sales Associate in store 1 who holds nothing of the catalog.
 */
export async function makeCatalogCompany(browser: Browser, testInfo: TestInfo, names: CatalogNames): Promise<CatalogPeople> {
  const keys = ["owner", "admin", "regional", "manager1", "manager2", "clerk"] as const;
  const people = {} as CatalogPeople;
  for (const key of keys) people[key] = await newGuest(browser, testInfo);
  const emails = Object.fromEntries(keys.map((key) => [key, newEmail()])) as Record<(typeof keys)[number], string>;

  await signUpOwnerWithStore(people.owner.page, emails.owner, names.store1, names.company);
  await joinCompanyCatalog(names.store1, names.company);
  await addRegionAndStore(people.owner.page, "South", names.store2);
  for (const key of keys.slice(1)) await signUpPlain(people[key].page, emails[key], key);
  await grantCompanyRole(emails.admin, emails.owner, "corporate_admin");
  await grantCompanyRole(emails.regional, emails.owner, "regional_manager", "North");
  await joinStore(emails.admin, names.store1, "sales_associate");
  await joinStore(emails.regional, names.store1, "sales_associate");
  await joinStore(emails.manager1, names.store1, "store_manager");
  await joinStore(emails.manager2, names.store2, "store_manager");
  await joinStore(emails.clerk, names.store1, "sales_associate");
  for (const key of ["admin", "regional", "manager1", "clerk"] as const) await enterStore(emails[key], names.store1);
  await enterStore(emails.manager2, names.store2);
  return people;
}

const catalogOfCompany = (company: string) => sql()`select c.id from catalogs c join companies co on co.id = c.company_id where co.name = ${company}`;

/** Adds a category to the company's catalog; returns its id. */
export async function addCompanyCategory(company: string, name: string): Promise<string> {
  const [catalog] = await catalogOfCompany(company);
  const [row] = await sql()`insert into product_categories (catalog_id, name) values (${catalog.id}, ${name}) returning id`;
  return String(row.id);
}

/** A product straight in the company's catalog, carried nowhere. */
export async function addCompanyProduct(company: string, p: { name: string; categoryId: string; color?: string }): Promise<string> {
  const [catalog] = await catalogOfCompany(company);
  const [row] = await sql()`insert into products (catalog_id, name, category_id, color) values (${catalog.id}, ${p.name}, ${p.categoryId}, ${p.color ?? "Sand"}) returning id`;
  return String(row.id);
}

/** A table with a top face in the store, for placing products; returns the face. */
export async function seedTableIn(storeName: string): Promise<string> {
  const db = sql();
  const [store] = await db`select id from organization where name = ${storeName}`;
  const outline = JSON.stringify([{ x: 0, y: 0 }, { x: 480, y: 0 }, { x: 480, y: 360 }, { x: 0, y: 360 }]);
  const table = randomUUID();
  const face = randomUUID();
  await db`insert into store_layouts (store_id, outline) values (${store.id}, ${outline}::jsonb) on conflict do nothing`;
  await db`insert into fixtures (id, store_id, type, name, x, y, width, depth) values (${table}, ${store.id}, 'table', 'Table 1', 360, 100, 72, 36)`;
  await db`insert into fixture_faces (id, store_id, fixture_id, side, grid_columns, grid_rows) values (${face}, ${store.id}, ${table}, 'top', 12, 3)`;
  return face;
}

/** Places a product the store carries on a face (a place on a table, as a planogram makes). */
export async function placeProduct(storeName: string, productName: string, faceId: string): Promise<void> {
  await sql()`insert into product_locations (store_id, product_id, presentation, face_id, col, row, col_span, row_span)
    select o.id, p.id, 'folded', ${faceId}, 0, 0, 4, 2 from organization o, products p where o.name = ${storeName} and p.name = ${productName}`;
}

/** Whether the store carries the product (a store_products row). */
export async function carries(storeName: string, productName: string): Promise<boolean> {
  const rows = await sql()`select 1 from store_products sp join organization o on o.id = sp.store_id join products p on p.id = sp.product_id where o.name = ${storeName} and p.name = ${productName}`;
  return rows.length > 0;
}
