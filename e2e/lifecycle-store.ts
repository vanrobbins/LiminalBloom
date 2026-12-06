// Setup and checks for the store lifecycle specs (0.8.10): disposable stores named "E2E Life ...", a second person and a custom role for the
// upgrade, and the record of a delete. Written straight to the development database as the owner, as the rest of the e2e setup does.
// store_deletions rows are permanent by design (a trigger refuses delete), so `clearDeletions` switches the trigger off for these test rows only.

import { randomUUID } from "node:crypto";

import { builtinRole } from "../lib/access/roles";

import { sql } from "./map-store";

export const lifeName = (label: string) => `E2E Life ${label} ${randomUUID().slice(0, 6)}`;

export async function storeIdByName(name: string): Promise<string | null> {
  const rows = await sql()`select id from organization where name = ${name}`;
  return typeof rows[0]?.id === "string" ? rows[0].id : null;
}

/** The record a delete left, or null. */
export async function deletionOf(name: string) {
  const rows = await sql()`select via, reason, deleted_by_name, company_id, catalog_id, rooms, counts from store_deletions where store_name = ${name}`;
  return rows[0] ?? null;
}

/** Removes the test deletion records (and marks nothing else): the sweep must not pick them up and the table must not grow with every run. */
export async function clearDeletions(): Promise<void> {
  const db = sql();
  await db.transaction([
    db`alter table store_deletions disable trigger user`,
    db`delete from store_deletions where store_name like 'E2E Life %'`,
    db`alter table store_deletions enable trigger user`,
  ]);
}

/** A custom role between the Assistant Manager and the VM Manager that holds the VM Manager's switches, so it nests; no two-step requirement. */
export async function addCustomRole(storeName: string, role = "Floor Lead"): Promise<string> {
  const switches = [...builtinRole("vm_manager").switches];
  const rows = await sql()`insert into role_definitions (store_id, name, rank, switches, requires_two_factor)
    select o.id, ${role}, 250, ${switches}, false from organization o where o.name = ${storeName} returning id`;
  return String(rows[0].id);
}

/** Puts a signed-up account in the store with the named role. */
export async function joinWithRole(email: string, storeName: string, roleName: string): Promise<void> {
  await sql()`insert into member (id, organization_id, user_id, role, created_at, role_id)
    select ${randomUUID()}, o.id, u.id, 'member', now(), (select id from role_definitions where store_id = o.id and name = ${roleName})
    from organization o, "user" u where o.name = ${storeName} and u.email = ${email}`;
}

/** One product in the store's own catalog, carried by the store. Returns its id. */
export async function addProduct(storeName: string, name: string): Promise<string> {
  const db = sql();
  const [store] = await db`select o.id, sc.catalog_id from organization o join store_catalogs sc on sc.store_id = o.id where o.name = ${storeName}`;
  const [category] = await db`insert into product_categories (catalog_id, name) values (${store.catalog_id}, 'Pants') returning id`;
  const [product] = await db`insert into products (catalog_id, name, style_number, category_id, color) values (${store.catalog_id}, ${name}, ${`LF-${randomUUID().slice(0, 6)}`}, ${category.id}, 'Black') returning id`;
  await db`insert into store_products (store_id, catalog_id, product_id) values (${store.id}, ${store.catalog_id}, ${product.id})`;
  return String(product.id);
}

export async function catalogOwner(storeName: string): Promise<{ catalogId: string; companyId: string | null; storeId: string | null }> {
  const rows = await sql()`select c.id, c.company_id, c.store_id from store_catalogs sc join catalogs c on c.id = sc.catalog_id join organization o on o.id = sc.store_id where o.name = ${storeName}`;
  return { catalogId: String(rows[0].id), companyId: (rows[0].company_id as string | null) ?? null, storeId: (rows[0].store_id as string | null) ?? null };
}

export async function roleOf(email: string, storeName: string): Promise<string | null> {
  const rows = await sql()`select rd.name from member m join "user" u on u.id = m.user_id join organization o on o.id = m.organization_id join role_definitions rd on rd.store_id = m.organization_id and rd.id = m.role_id where u.email = ${email} and o.name = ${storeName}`;
  return typeof rows[0]?.name === "string" ? rows[0].name : null;
}

/** Everything the lifecycle specs made: deletion records, company requests by these accounts go with their accounts (clearCompanies). */
export async function clearLifecycle(): Promise<void> {
  await clearDeletions();
}
