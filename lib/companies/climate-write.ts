// Climates (0.7.4 spec 3.1): a region's, and a store's own override of it (null = same as the region). Same shape
// as structure-write.ts: one statement with its company_events row, then the fan-out as its own statement in the
// same batch, for the stores whose climate changed. The fan-out only adds products.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

import { logCompanyEvent, type CompanyActor } from "./events";
import { fanOutCoveringIn, type Climate } from "./groups-sql";

export type ClimateOutcome = { status: "set" | "unchanged" | "gone" };

/** Sets (or clears, `climate` null) a region's climate; its stores with no override of their own pick up what that climate is assigned. */
export async function setRegionClimate(companyId: string, actor: CompanyActor, regionId: string, climate: Climate | null): Promise<ClimateOutcome> {
  const [done] = await db.batch([
    db.execute(sql`
      with changed as (
        update regions g set climate = ${climate}::store_climate, version = g.version + 1, updated_at = now()
        from regions old
        where g.id = ${regionId} and g.company_id = ${companyId} and old.id = g.id and g.climate is distinct from ${climate}::store_climate
        returning g.name, old.climate::text as old_climate, g.climate::text as new_climate),
      logged as (${logCompanyEvent(companyId, actor, "region_climate_set", "changed", sql`jsonb_build_object('region', r.name, 'from', r.old_climate, 'to', r.new_climate)`)})
      select id from logged`),
    // The stores are read by the statement itself, after the update, so a store moved in meanwhile is covered too.
    db.execute(fanOutCoveringIn(sql`select store_id from store_profiles where company_id = ${companyId} and region_id = ${regionId} and climate_override is null`)),
  ]);
  if (done.rows.length === 1) return { status: "set" };
  const here = await db.execute(sql`select climate::text as climate from regions where id = ${regionId} and company_id = ${companyId}`);
  if (here.rows.length !== 1) return { status: "gone" };
  return { status: (here.rows[0] as { climate: string | null }).climate === climate ? "unchanged" : "gone" };
}

/** Sets (or clears, `climate` null: "Same as region") a store's own climate. */
export async function setStoreClimate(companyId: string, actor: CompanyActor, storeId: string, climate: Climate | null): Promise<ClimateOutcome> {
  const [done] = await db.batch([
    db.execute(sql`
      with changed as (
        update store_profiles sp set climate_override = ${climate}::store_climate, version = sp.version + 1, updated_at = now()
        from store_profiles old
        where sp.store_id = ${storeId} and sp.company_id = ${companyId} and old.store_id = sp.store_id
          and sp.climate_override is distinct from ${climate}::store_climate
        returning sp.store_id, old.climate_override::text as old_climate, sp.climate_override::text as new_climate),
      logged as (${logCompanyEvent(
        companyId,
        actor,
        "store_climate_set",
        "changed",
        sql`jsonb_build_object('store', (select name from organization where id = r.store_id), 'from', r.old_climate, 'to', r.new_climate)`,
      )})
      select id from logged`),
    // Only this company's own store: another company's storeId matched nothing above and must not be touched here (0.8.4c A3).
    db.execute(fanOutCoveringIn(sql`select store_id from store_profiles where store_id = ${storeId} and company_id = ${companyId}`)),
  ]);
  if (done.rows.length === 1) return { status: "set" };
  const here = await db.execute(sql`select climate_override::text as climate from store_profiles where store_id = ${storeId} and company_id = ${companyId}`);
  if (here.rows.length !== 1) return { status: "gone" };
  return { status: (here.rows[0] as { climate: string | null }).climate === climate ? "unchanged" : "gone" };
}
