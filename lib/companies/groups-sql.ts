// The one place that decides which stores an assignment covers (0.7.4 spec 3.1-3.2): a store's climate, whether an
// assignment covers a store (all / region / volume / climate: union, any one covering carries it), the stores of a
// group, and the fan-out that carries every covering assignment's products. Pure SQL fragments, no database calls;
// callers run them as the table owner after the company guard. A new group kind is a change here and in the
// catalog_assignments check.

import { sql, type SQL } from "drizzle-orm";

export const CLIMATES = ["hot", "cold", "temperate"] as const;
export type Climate = (typeof CLIMATES)[number];

/** Who an assignment (or a send) is aimed at: every store of the catalog, a region, a volume group, or a climate. */
export type StoreGroup = { kind: "all" } | { kind: "region"; regionId: string } | { kind: "volume"; volumeGroupId: string } | { kind: "climate"; climate: Climate };

/** The stored `group_id` of an assignment of the group (null for "all"). */
export const groupIdOf = (group: StoreGroup): string | null =>
  group.kind === "region" ? group.regionId : group.kind === "volume" ? group.volumeGroupId : group.kind === "climate" ? group.climate : null;

/** The store's climate as text: its own override, else its region's, else null. `store` is a SQL fragment (a column or a value). */
export const storeClimate = (store: SQL): SQL => sql`(
  select coalesce(gsp.climate_override, gr.climate)::text from store_profiles gsp left join regions gr on gr.id = gsp.region_id
  where gsp.store_id = ${store})`;

/** Does the assignment (a table alias of catalog_assignments, e.g. "a") cover the store? */
export const coveredBy = (store: SQL, assignment: string): SQL => {
  const a = sql.raw(assignment);
  return sql`(${a}.group_kind = 'all'
    or (${a}.group_kind = 'region' and ${a}.group_id = (select gsp.region_id from store_profiles gsp where gsp.store_id = ${store}))
    or (${a}.group_kind = 'volume' and ${a}.group_id = (select gsp.volume_group_id from store_profiles gsp where gsp.store_id = ${store}))
    or (${a}.group_kind = 'climate' and ${a}.group_id = ${storeClimate(store)}))`;
};

/** The catalog's stores (as `store_id`) that are in the group. */
export const groupStores = (catalogId: string, group: StoreGroup): SQL => {
  const base = sql`select sc.store_id from store_catalogs sc where sc.catalog_id = ${catalogId}::uuid`;
  switch (group.kind) {
    case "all":
      return base;
    case "region":
      return sql`${base} and (select gsp.region_id from store_profiles gsp where gsp.store_id = sc.store_id) = ${group.regionId}`;
    case "volume":
      return sql`${base} and (select gsp.volume_group_id from store_profiles gsp where gsp.store_id = sc.store_id) = ${group.volumeGroupId}`;
    case "climate":
      return sql`${base} and ${storeClimate(sql`sc.store_id`)} = ${group.climate}`;
  }
};

const storeIdList = (storeIds: readonly string[]): SQL => sql.join(storeIds.map((id) => sql`${id}::text`), sql`, `);

/**
 * One insert that gives each of the stores a `store_products` row (carried_by 'assignment') for every product an
 * assignment covers them for. Never removes and never touches a row that exists. Run it as its OWN statement after
 * the change that regrouped the stores, in the same transaction (db.batch): inside the same statement as the update
 * (a CTE) it would still read the old region, volume group and climate.
 */
export const fanOutCovering = (storeIds: readonly string[]): SQL => {
  if (storeIds.length === 0) return sql`select 1 where false`;
  return fanOutCoveringIn(storeIdList(storeIds));
};

/** The same fan-out for the stores a subquery names (as `store_id`), read when the statement runs, inside the transaction. */
export const fanOutCoveringIn = (storeIdsSql: SQL): SQL => sql`
    insert into store_products (store_id, catalog_id, product_id, carried_by)
    select distinct sc.store_id, a.catalog_id, a.product_id, 'assignment'
    from store_catalogs sc join catalog_assignments a on a.catalog_id = sc.catalog_id
    where sc.store_id in (${storeIdsSql}) and ${coveredBy(sql`sc.store_id`, "a")}
    on conflict do nothing`;
