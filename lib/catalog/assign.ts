// A company's standing assignments (0.7.3 spec §2.3b, §3): "stores in this group carry this product", applied
// by fan-out into store_products. Run as the table owner from the company guard: `catalogId` comes from the
// guard (catalogIdForCompany after requireCompanyForAction("company.assign")), never a request. One batch is
// one transaction, so an assignment and its fan-out land together. Un-assign never removes places: a row that
// is placed stays and is reported back.

import "server-only";

import { and, asc, eq, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { catalogAssignments, catalogs, regions, roleAssignments, volumeGroups } from "@/db/schema";
import { CLIMATES, coveredBy, fanOutCovering, groupIdOf, groupStores, type StoreGroup } from "@/lib/companies/groups-sql";
import { isRestrictViolation } from "@/lib/products/errors";
import { deleteImagesQuietly } from "@/lib/products/images";

/** The most products one bulk assign takes (as Carry all shown). */
export const ASSIGN_MAX = 500;
export const assignTooManyText = `That is more than ${ASSIGN_MAX} products. Narrow the filter and try again.`;
export const assignRegionOnlyText = "You can only assign products to your own region.";
export const assignNoRegionText = "You have no region to assign products to.";

/** All stores, a region, a volume group or a climate (0.7.4); a regional manager can use "region" only. */
export type AssignGroup = StoreGroup;

/**
 * What the actor's `company.assign` allows (the switch itself is checked by the action's guard): "all" groups,
 * or "region" only, where the region is the actor's regional-manager assignment read here, never from input.
 */
export type AssignActor = { userId: string; companyId: string; scope: "all" | "region" };

/**
 * The actor for a person's `company.assign`: null without the switch, "region" for a regional manager (their
 * region is read from role_assignments by `check`), "all" for every other company role.
 */
export function assignActorFor(userId: string, company: { id: string; role: string; switches: readonly string[] }): AssignActor | null {
  if (!company.switches.includes("company.assign")) return null;
  return { userId, companyId: company.id, scope: company.role === "regional_manager" ? "region" : "all" };
}

export type AssignOutcome =
  | { status: "assigned"; assigned: number }
  | { status: "refused"; message: string }
  | { status: "invalid-region" | "invalid-group" }
  | { status: "too-many"; max: number; message: string };

export type UnassignOutcome =
  | { status: "unassigned"; removed: number; stillCarried: number; message: string | null }
  | { status: "refused"; message: string }
  | { status: "invalid-region" | "invalid-group" };

export const stillCarriedText = (n: number) => `Still carried in ${n} ${n === 1 ? "store" : "stores"} where it's placed or has stock.`;

const idList = (ids: readonly string[]) => sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);

/** Null when the actor may use the group, else the refusal; a missing region / volume group of this company is "invalid-region" / "invalid-group". */
async function check(catalogId: string, actor: AssignActor, group: AssignGroup): Promise<{ message: string } | "invalid-region" | "invalid-group" | null> {
  if (group.kind === "region") {
    const [region] = await db
      .select({ id: regions.id })
      .from(regions)
      .innerJoin(catalogs, eq(catalogs.companyId, regions.companyId))
      .where(and(eq(catalogs.id, catalogId), eq(regions.id, group.regionId)));
    if (!region) return "invalid-region";
  }
  if (group.kind === "volume") {
    const [found] = await db
      .select({ id: volumeGroups.id })
      .from(volumeGroups)
      .innerJoin(catalogs, eq(catalogs.companyId, volumeGroups.companyId))
      .where(and(eq(catalogs.id, catalogId), eq(volumeGroups.id, group.volumeGroupId)));
    if (!found) return "invalid-group";
  }
  if (group.kind === "climate" && !CLIMATES.includes(group.climate)) return "invalid-group";
  if (actor.scope === "all") return null;
  const [mine] = await db
    .select({ regionId: roleAssignments.regionId })
    .from(roleAssignments)
    .where(and(eq(roleAssignments.companyId, actor.companyId), eq(roleAssignments.userId, actor.userId), eq(roleAssignments.role, "regional_manager")));
  if (!mine?.regionId) return { message: assignNoRegionText };
  if (group.kind !== "region" || group.regionId !== mine.regionId) return { message: assignRegionOnlyText };
  return null;
}

/** Assigns these products to the group and carries them in every store currently in it; idempotent. */
export async function assignProduct(catalogId: string, actor: AssignActor, productIds: readonly string[], group: AssignGroup): Promise<AssignOutcome> {
  const ids = [...new Set(productIds)];
  if (ids.length > ASSIGN_MAX) return { status: "too-many", max: ASSIGN_MAX, message: assignTooManyText };
  const denied = await check(catalogId, actor, group);
  if (denied === "invalid-region" || denied === "invalid-group") return { status: denied };
  if (denied) return { status: "refused", message: denied.message };
  if (ids.length === 0) return { status: "assigned", assigned: 0 };
  const groupId = groupIdOf(group);
  const [inserted] = await db.batch([
    db.execute(sql`
      insert into catalog_assignments (catalog_id, product_id, group_kind, group_id, created_by)
      select p.catalog_id, p.id, ${group.kind}::text, ${groupId}::text, ${actor.userId}::text
      from products p where p.catalog_id = ${catalogId}::uuid and p.id in (${idList(ids)})
      on conflict do nothing
      returning id`),
    db.execute(sql`
      insert into store_products (store_id, catalog_id, product_id, carried_by)
      select s.store_id, p.catalog_id, p.id, 'assignment'
      from products p cross join (${groupStores(catalogId, group)}) s
      where p.catalog_id = ${catalogId}::uuid and p.id in (${idList(ids)})
      on conflict do nothing`),
  ]);
  return { status: "assigned", assigned: inserted.rows.length };
}

/** Is the product placed (location, placement, or an adjustment's target or replacement) in the store? */
const placedIn = (store: SQL, product: SQL) => sql`(
  exists (select 1 from product_locations x where x.store_id = ${store} and x.product_id = ${product})
  or exists (select 1 from planogram_placements x where x.store_id = ${store} and x.product_id = ${product})
  or exists (select 1 from planogram_adjustment_changes x where x.store_id = ${store} and (x.target_product_id = ${product} or x.replacement_product_id = ${product})))`;

/** Does the store hold a stock number or ledger history for the product? Un-assigning keeps such a row, like a placed one. */
const hasStock = (store: SQL, product: SQL) => sql`(
  sp.quantity is not null
  or exists (select 1 from stock_movements x where x.store_id = ${store} and x.product_id = ${product}))`;

/** Another assignment of the product that still covers the store (all, its region, volume group or climate). */
const covered = (store: SQL, product: SQL) => sql`exists (
  select 1 from catalog_assignments a where a.product_id = ${product} and ${coveredBy(store, "a")})`;

/**
 * Removes the assignment, then each group store's row for the product when the assignment put it there
 * (carried_by 'assignment'; a store's own Carry survives), it is not placed, and no other assignment still
 * covers the store. Placed rows and rows with stock (a number or ledger history) stay and are counted.
 */
export async function unassignProduct(catalogId: string, actor: AssignActor, productId: string, group: AssignGroup): Promise<UnassignOutcome> {
  const denied = await check(catalogId, actor, group);
  if (denied === "invalid-region" || denied === "invalid-group") return { status: denied };
  if (denied) return { status: "refused", message: denied.message };
  const groupId = groupIdOf(group);
  const store = sql.raw("sp.store_id");
  const product = sql.raw("sp.product_id");
  // A place made by a store while the batch runs holds the product's key: the delete then fails on the restrict key
  // (23001) and the batch, one transaction, writes nothing. Run it again once: the new place keeps its row and is reported.
  for (let tries = 0; tries < 2; tries++) {
    try {
      const outcome = await unassignBatch(catalogId, productId, group, groupId, store, product);
      // The rows it removed take their stores' own images with them: the files go now that the batch has committed.
      await deleteImagesQuietly(outcome.overrides);
      return outcome.reply;
    } catch (error) {
      if (!isRestrictViolation(error)) throw error;
    }
  }
  return { status: "refused", message: "A store placed it while this ran, so nothing changed. Try again." };
}

async function unassignBatch(
  catalogId: string,
  productId: string,
  group: AssignGroup,
  groupId: string | null,
  store: SQL,
  product: SQL,
): Promise<{ reply: UnassignOutcome; overrides: string[] }> {
  const [, removed, left] = await db.batch([
    db.execute(sql`
      delete from catalog_assignments where catalog_id = ${catalogId}::uuid and product_id = ${productId}::uuid
        and group_kind = ${group.kind} and coalesce(group_id, '') = coalesce(${groupId}::text, '')`),
    db.execute(sql`
      delete from store_products sp
      where sp.catalog_id = ${catalogId}::uuid and sp.product_id = ${productId}::uuid
        and sp.carried_by = 'assignment' and sp.store_id in (${groupStores(catalogId, group)})
        and not ${placedIn(store, product)} and not ${hasStock(store, product)} and not ${covered(store, product)}
      returning sp.store_id, sp.image_override`),
    db.execute(sql`
      select sp.store_id from store_products sp
      where sp.catalog_id = ${catalogId}::uuid and sp.product_id = ${productId}::uuid
        and sp.carried_by = 'assignment' and sp.store_id in (${groupStores(catalogId, group)})
        and (${placedIn(store, product)} or ${hasStock(store, product)}) and not ${covered(store, product)}`),
  ]);
  const stillCarried = left.rows.length;
  const overrides = (removed.rows as { image_override: string | null }[]).flatMap((r) => (r.image_override ? [r.image_override] : []));
  return { reply: { status: "unassigned", removed: removed.rows.length, stillCarried, message: stillCarried > 0 ? stillCarriedText(stillCarried) : null }, overrides };
}

export type AssignmentRow = {
  kind: "all" | "region" | "volume" | "climate";
  /** The stored group id: a region or volume group id, or the climate for "climate" (null for "all"). */
  regionId: string | null;
  regionName: string | null;
  volumeName: string | null;
  createdAt: Date;
};

/** A product's assignments, for its sheet: "All stores" first, then regions, volume groups and climates by name. */
export async function assignmentsFor(catalogId: string, productId: string): Promise<AssignmentRow[]> {
  const rows = await db
    .select({ kind: catalogAssignments.groupKind, regionId: catalogAssignments.groupId, regionName: regions.name, volumeName: volumeGroups.name, createdAt: catalogAssignments.createdAt })
    .from(catalogAssignments)
    .leftJoin(regions, and(eq(catalogAssignments.groupKind, "region"), eq(regions.id, catalogAssignments.groupId)))
    .leftJoin(volumeGroups, and(eq(catalogAssignments.groupKind, "volume"), eq(volumeGroups.id, catalogAssignments.groupId)))
    .where(and(eq(catalogAssignments.catalogId, catalogId), eq(catalogAssignments.productId, productId)))
    .orderBy(asc(catalogAssignments.groupKind), asc(regions.name), asc(volumeGroups.name), asc(catalogAssignments.groupId));
  return rows as AssignmentRow[];
}
