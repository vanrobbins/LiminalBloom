// What the company page needs to show volume groups and climates (0.7.4 spec 3.1), read as the table owner
// with the company id from the session.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

import { storeClimate, type Climate } from "./groups-sql";

export type VolumeGroupRow = { id: string; name: string; version: number; stores: number };
export type StoreGroupRow = { storeId: string; name: string; regionId: string | null; volumeGroupId: string | null; volumeGroupName: string | null; climate: Climate | null; climateOverridden: boolean };
export type RegionClimateRow = { id: string; name: string; climate: Climate | null };

/** The company's volume groups by name, each with how many stores are in it. */
export async function listVolumeGroups(companyId: string): Promise<VolumeGroupRow[]> {
  const done = await db.execute(sql`
    select g.id, g.name, g.version, (select count(*)::int from store_profiles sp where sp.volume_group_id = g.id) as stores
    from volume_groups g where g.company_id = ${companyId} order by lower(g.name), g.id`);
  return done.rows as VolumeGroupRow[];
}

/** Each store of the company: its volume group, its climate as it resolves (own override, else its region's), and whether that is its own. */
export async function listStoreGroups(companyId: string): Promise<StoreGroupRow[]> {
  const done = await db.execute(sql`
    select sp.store_id as "storeId", o.name, sp.region_id as "regionId", sp.volume_group_id as "volumeGroupId", g.name as "volumeGroupName",
      ${storeClimate(sql`sp.store_id`)} as climate, sp.climate_override is not null as "climateOverridden"
    from store_profiles sp join organization o on o.id = sp.store_id left join volume_groups g on g.id = sp.volume_group_id
    where sp.company_id = ${companyId} order by lower(o.name), sp.store_id`);
  return done.rows as StoreGroupRow[];
}

/** One store's volume group and climate (the same row `listStoreGroups` gives it), for a page that shows only its own store. */
export async function storeGroupOf(companyId: string, storeId: string): Promise<StoreGroupRow | undefined> {
  const done = await db.execute(sql`
    select sp.store_id as "storeId", o.name, sp.region_id as "regionId", sp.volume_group_id as "volumeGroupId", g.name as "volumeGroupName",
      ${storeClimate(sql`sp.store_id`)} as climate, sp.climate_override is not null as "climateOverridden"
    from store_profiles sp join organization o on o.id = sp.store_id left join volume_groups g on g.id = sp.volume_group_id
    where sp.company_id = ${companyId} and sp.store_id = ${storeId}`);
  return done.rows[0] as StoreGroupRow | undefined;
}

/** Each region with its climate (null = none). */
export async function listRegionClimates(companyId: string): Promise<RegionClimateRow[]> {
  const done = await db.execute(sql`select id, name, climate::text as climate from regions where company_id = ${companyId} order by lower(name), id`);
  return done.rows as RegionClimateRow[];
}
