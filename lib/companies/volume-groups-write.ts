// Volume groups and where a store sits in them (0.7.4 spec 3.1, 4.3), as the table owner with the company id
// filtered by hand: the action's guard (company.structure) supplies it from the session. Each change is one
// statement that also inserts its company_events row; a regrouping is followed by its own fan-out statement
// (groups-sql.ts) in the same batch, which only ever adds products.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

import { logCompanyEvent, type CompanyActor } from "./events";
import { fanOutCoveringIn } from "./groups-sql";
import { cleanVolumeGroupName, MAX_VOLUME_GROUPS } from "./limits";
import { hasCode, isUnique } from "./structure-write";

export type VolumeGroupOutcome = { status: "added" | "renamed" | "unchanged" | "invalid" | "taken" | "full" | "stale" | "gone" };

export async function addVolumeGroup(companyId: string, actor: CompanyActor, rawName: string): Promise<VolumeGroupOutcome> {
  const name = cleanVolumeGroupName(rawName);
  if (name === null) return { status: "invalid" };
  try {
    // The company's volume groups are counted after a lock on the company, so two adds at 11 can't both pass.
    const [, done] = await db.batch([
      db.execute(sql`select pg_advisory_xact_lock(hashtext('volume-groups:' || ${companyId}))`),
      db.execute(sql`
      with added as (
        insert into volume_groups (company_id, name)
        select ${companyId}::text, ${name}::text where (select count(*) from volume_groups where company_id = ${companyId}) < ${MAX_VOLUME_GROUPS}
        returning id, name),
      logged as (${logCompanyEvent(companyId, actor, "volume_group_added", "added", sql`jsonb_build_object('name', r.name)`)})
      select id from logged`),
    ]);
    return { status: done.rows.length === 1 ? "added" : "full" };
  } catch (error) {
    if (isUnique(error)) return { status: "taken" };
    // The company is gone (volume_groups.company_id's foreign key).
    if (hasCode(error, "23503")) return { status: "gone" };
    throw error;
  }
}

/** Pinned to the version the page showed, like a region rename. */
export async function renameVolumeGroup(companyId: string, actor: CompanyActor, groupId: string, seen: { name: string; version: number }, rawName: string): Promise<VolumeGroupOutcome> {
  const name = cleanVolumeGroupName(rawName);
  if (name === null) return { status: "invalid" };
  if (name === seen.name) return { status: "unchanged" };
  try {
    const done = await db.execute(sql`
      with renamed as (
        update volume_groups g set name = ${name}, version = g.version + 1, updated_at = now()
        from volume_groups old
        where g.id = ${groupId} and g.company_id = ${companyId} and old.id = g.id and g.version = ${seen.version}
        returning old.name as old_name, g.name as new_name),
      logged as (${logCompanyEvent(companyId, actor, "volume_group_renamed", "renamed", sql`jsonb_build_object('from', r.old_name, 'to', r.new_name)`)})
      select id from logged`);
    return { status: done.rows.length === 1 ? "renamed" : "stale" };
  } catch (error) {
    if (isUnique(error)) return { status: "taken" };
    throw error;
  }
}

/** What deleting the group would do, for the confirm text: its stores lose it, its assignments go (store_products stay). */
export async function volumeGroupImpact(companyId: string, groupId: string): Promise<{ stores: number; products: number } | null> {
  const done = await db.execute(sql`
    select (select count(*)::int from store_profiles where company_id = ${companyId} and volume_group_id = g.id) as stores,
           (select count(*)::int from catalog_assignments a join catalogs c on c.id = a.catalog_id
             where c.company_id = ${companyId} and a.group_kind = 'volume' and a.group_id = g.id) as products
    from volume_groups g where g.id = ${groupId} and g.company_id = ${companyId}`);
  return done.rows.length === 1 ? (done.rows[0] as { stores: number; products: number }) : null;
}

export type VolumeGroupDeleted = { status: "deleted"; stores: number; products: number } | { status: "gone" };

/** One statement: its `volume` assignments go, the foreign key nulls the stores' group; no store_products row is touched. */
export async function deleteVolumeGroup(companyId: string, actor: CompanyActor, groupId: string): Promise<VolumeGroupDeleted> {
  const done = await db.execute(sql`
    with dropped as (
      delete from catalog_assignments a where a.group_kind = 'volume' and a.group_id = ${groupId}
        and a.catalog_id = (select id from catalogs where company_id = ${companyId})
        and exists (select 1 from volume_groups g where g.id = ${groupId} and g.company_id = ${companyId})
      returning 1),
    gone as (
      delete from volume_groups g where g.id = ${groupId} and g.company_id = ${companyId}
      returning g.id, g.name),
    info as (
      select gone.name, (select count(*)::int from store_profiles sp where sp.company_id = ${companyId} and sp.volume_group_id = gone.id) as stores,
        (select count(*)::int from dropped) as products from gone),
    logged as (${logCompanyEvent(companyId, actor, "volume_group_deleted", "info", sql`jsonb_build_object('name', r.name, 'stores', r.stores, 'products', r.products)`)})
    select stores, products from info`);
  if (done.rows.length !== 1) return { status: "gone" };
  return { status: "deleted", ...(done.rows[0] as { stores: number; products: number }) };
}

export type StoreVolumeOutcome = { status: "set" | "unchanged" | "gone" };

/** Puts a store of this company in a volume group of this company, or in none (`groupId` null). */
export async function setStoreVolumeGroup(companyId: string, actor: CompanyActor, storeId: string, groupId: string | null): Promise<StoreVolumeOutcome> {
  const target = groupId === null ? sql`true` : sql`exists (select 1 from volume_groups where id = ${groupId} and company_id = ${companyId})`;
  let done;
  try {
    // The fan-out is its own statement after the change (same transaction): in the CTE it would read the old group.
    [done] = await db.batch([
      db.execute(sql`
        with changed as (
          update store_profiles sp set volume_group_id = ${groupId}::text, version = sp.version + 1, updated_at = now()
          from store_profiles old
          where sp.store_id = ${storeId} and sp.company_id = ${companyId} and old.store_id = sp.store_id
            and sp.volume_group_id is distinct from ${groupId}::text and ${target}
          returning sp.store_id, old.volume_group_id as old_group, sp.volume_group_id as new_group),
        logged as (${logCompanyEvent(
          companyId,
          actor,
          "store_volume_set",
          "changed",
          sql`jsonb_build_object('store', (select name from organization where id = r.store_id), 'from', (select name from volume_groups where id = r.old_group), 'to', (select name from volume_groups where id = r.new_group))`,
        )})
        select id from logged`),
      // Only this company's own store: another company's storeId matched nothing above and must not be touched here (0.8.4c A3).
    db.execute(fanOutCoveringIn(sql`select store_id from store_profiles where store_id = ${storeId} and company_id = ${companyId}`)),
    ]);
  } catch (error) {
    // The group was deleted between the existence check and the update (the composite foreign key).
    if (hasCode(error, "23503")) return { status: "gone" };
    throw error;
  }
  if (done.rows.length === 1) return { status: "set" };
  const here = await db.execute(sql`select volume_group_id from store_profiles where store_id = ${storeId} and company_id = ${companyId}`);
  if (here.rows.length !== 1) return { status: "gone" };
  return { status: (here.rows[0] as { volume_group_id: string | null }).volume_group_id === groupId ? "unchanged" : "gone" };
}
