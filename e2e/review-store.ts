// Helpers for review.spec.ts (0.7.5 review queue): a store of its own with a VM Manager (the sign-up's own account, moved to
// that role), two VM Workers joined behind the scenes, Table 1 with the pant and a second in-stock pant for Quick Adjust,
// and a reader of the review rounds. Rows are written straight to the development database as the owner, as
// live-planogram-store.ts does; account-store.ts's clearAccounts removes the people and the store.

import { randomUUID } from "node:crypto";

import { seedLiveStore } from "./live-planogram-store";
import { addProduct, catalogOf, sql } from "./map-store";

export const PANT = "E2E High-Rise Pant";
export const SLIM = "E2E Slim Pant";

export type ReviewSeed = { store: string; fixtureId: string; pantId: string };

/** Table 1 with the pant on the floor (live-planogram-store.ts) plus the in-stock Slim Pant, the first Quick Adjust suggestion. */
export async function seedReviewStore(store: string): Promise<ReviewSeed> {
  await seedLiveStore(store);
  const db = sql();
  const [pant] = await db`select id, category_id from products where catalog_id = ${await catalogOf(store)} and style_number = 'E2E-HRP-01'`;
  await addProduct(store, { name: SLIM, styleNumber: "E2E-SP-01", categoryId: String(pant.category_id), color: "Black", sizeRange: "0–14" });
  const [fixture] = await db`select id from fixtures where store_id = ${store} and name = 'Table 1'`;
  return { store, fixtureId: String(fixture.id), pantId: String(pant.id) };
}

/** Puts an account in a store as a member with this built-in role (neither asks for two-factor). */
export async function joinAs(email: string, storeName: string, builtin: "vm_worker" | "vm_manager"): Promise<void> {
  await sql()`insert into member (id, organization_id, user_id, role, created_at, role_id)
    select ${randomUUID()}, o.id, u.id, 'member', now(), (select id from role_definitions where store_id = o.id and builtin = ${builtin})
    from organization o, "user" u where o.name = ${storeName} and u.email = ${email}`;
}

/** Moves an account that already belongs to the store (its creator) to this built-in role. */
export async function becomeRole(email: string, store: string, builtin: "vm_worker" | "vm_manager"): Promise<void> {
  const db = sql();
  const [role] = await db`select id from role_definitions where store_id = ${store} and builtin = ${builtin}`;
  await db`update member set role_id = ${role.id} where organization_id = ${store} and user_id = (select id from "user" where email = ${email})`;
}

/** The review rounds of the store, oldest first: "planogram:waiting", "adjustment:published". */
export async function reviewStates(store: string): Promise<string[]> {
  const rows = await sql()`select (case when adjustment_id is null then 'planogram' else 'adjustment' end) || ':' || state as s from planogram_reviews where store_id = ${store} order by created_at`;
  return rows.map((r) => String(r.s));
}
