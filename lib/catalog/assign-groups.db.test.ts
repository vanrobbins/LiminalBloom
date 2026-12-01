// 0.7.4 S2: volume and climate assignments and the shared covering rule (spec 3.1-3.2, 8 Groups). A store's climate is
// its override, else its region's; an assignment covers by all / region / volume / climate (union); un-assign keeps a
// row any other kind still covers; fanOutCovering only adds.

import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { products, regions, storeProducts, storeProfiles, volumeGroups } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { fanOutCovering, storeClimate } from "@/lib/companies/groups-sql";
import { assignCompanyRole, dropCompanies, makeBareAccount, makeCompany, makeCompanyStore, makeRegion } from "@/lib/companies/test-companies";
import { catalogOf, dropStores, seedStoreFixtures } from "@/lib/products/test-stores";

import { assignProduct, assignRegionOnlyText, unassignProduct, type AssignActor } from "./assign";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/**
 * Company with region A (hot) and B (cold); volume groups V1, V2. Stores: s1 (A, V1), s2 (B, V2), s3 (no region, V1,
 * override temperate), s4 (A, override cold), s5 (no region, no group). Climates: s1 hot, s2 cold, s3 temperate, s4 cold, s5 none.
 */
async function setup(label: string) {
  const owner = await makeBareAccount(`${label}-owner`);
  const company = await makeCompany(label, owner);
  const a = await makeRegion(company.id, "Region A");
  const b = await makeRegion(company.id, "Region B");
  await db.update(regions).set({ climate: "hot" }).where(eq(regions.id, a));
  await db.update(regions).set({ climate: "cold" }).where(eq(regions.id, b));
  const [v1, v2] = (await db.insert(volumeGroups).values([{ companyId: company.id, name: "Low" }, { companyId: company.id, name: "High" }]).returning({ id: volumeGroups.id })).map((r) => r.id);
  const s1 = (await makeCompanyStore(company.id, a, `${label}-1`)).store;
  const s2 = (await makeCompanyStore(company.id, b, `${label}-2`)).store;
  const s3 = (await makeCompanyStore(company.id, null, `${label}-3`)).store;
  const s4 = (await makeCompanyStore(company.id, a, `${label}-4`)).store;
  const s5 = (await makeCompanyStore(company.id, null, `${label}-5`)).store;
  const setProfile = (store: string, set: Partial<typeof storeProfiles.$inferInsert>) => db.update(storeProfiles).set(set).where(eq(storeProfiles.storeId, store));
  await setProfile(s1, { volumeGroupId: v1 });
  await setProfile(s2, { volumeGroupId: v2 });
  await setProfile(s3, { volumeGroupId: v1, climateOverride: "temperate" });
  await setProfile(s4, { climateOverride: "cold" });
  const f = await seedStoreFixtures(s1);
  const catalogId = await catalogOf(s1);
  const actor: AssignActor = { userId: owner, companyId: company.id, scope: "all" };
  const product = async (name: string) => {
    const [row] = await db.insert(products).values({ catalogId, name, styleNumber: `T-${randomUUID().slice(0, 8)}`, categoryId: f.categoryId, color: "Black" }).returning({ id: products.id });
    return row.id;
  };
  return { owner, company, a, b, v1, v2, s1, s2, s3, s4, s5, catalogId, actor, product, setProfile };
}

const carriers = async (productId: string) =>
  (await db.select({ storeId: storeProducts.storeId }).from(storeProducts).where(eq(storeProducts.productId, productId))).map((r) => r.storeId).sort();
const sorted = (...ids: string[]) => ids.sort();

describe("climate resolution", { timeout: 60_000 }, () => {
  it("is the store's override, else its region's, else none", async () => {
    const t = await setup("gr-climate");
    const read = async (store: string) => {
      const res = await db.execute(sql`select ${storeClimate(sql`${store}::text`)} as climate`);
      return (res.rows[0] as { climate: string | null }).climate;
    };
    expect(await read(t.s1)).toBe("hot");
    expect(await read(t.s2)).toBe("cold");
    expect(await read(t.s3)).toBe("temperate");
    expect(await read(t.s4)).toBe("cold");
    expect(await read(t.s5)).toBeNull();
  });
});

describe("assign by volume and climate", { timeout: 60_000 }, () => {
  it("carries a volume group's product in that group's stores only", async () => {
    const t = await setup("gr-vol");
    const p = await t.product("Low tee");
    expect(await assignProduct(t.catalogId, t.actor, [p], { kind: "volume", volumeGroupId: t.v1 })).toEqual({ status: "assigned", assigned: 1 });
    expect(await carriers(p)).toEqual(sorted(t.s1, t.s3));
  });

  it("carries a climate's product by each store's resolved climate (override beats region)", async () => {
    const t = await setup("gr-clim");
    const cold = await t.product("Coat");
    const hot = await t.product("Shorts");
    const mild = await t.product("Tee");
    await assignProduct(t.catalogId, t.actor, [cold], { kind: "climate", climate: "cold" });
    await assignProduct(t.catalogId, t.actor, [hot], { kind: "climate", climate: "hot" });
    await assignProduct(t.catalogId, t.actor, [mild], { kind: "climate", climate: "temperate" });
    expect(await carriers(cold)).toEqual(sorted(t.s2, t.s4));
    expect(await carriers(hot)).toEqual([t.s1]);
    expect(await carriers(mild)).toEqual([t.s3]);
  });

  it("refuses another company's volume group and a made-up climate; a regional manager may assign their region only", async () => {
    const t = await setup("gr-refuse");
    const other = await setup("gr-refuse-2");
    const p = await t.product("X");
    expect(await assignProduct(t.catalogId, t.actor, [p], { kind: "volume", volumeGroupId: other.v1 })).toEqual({ status: "invalid-group" });
    expect(await assignProduct(t.catalogId, t.actor, [p], { kind: "climate", climate: "wet" as "hot" })).toEqual({ status: "invalid-group" });
    expect(await unassignProduct(t.catalogId, t.actor, p, { kind: "volume", volumeGroupId: other.v1 })).toEqual({ status: "invalid-group" });
    expect(await carriers(p)).toEqual([]);

    const rm = await makeBareAccount("gr-refuse-rm");
    await assignCompanyRole(t.company.id, rm, "regional_manager", t.a);
    const rmActor: AssignActor = { userId: rm, companyId: t.company.id, scope: "region" };
    const refused = { status: "refused", message: assignRegionOnlyText };
    expect(await assignProduct(t.catalogId, rmActor, [p], { kind: "volume", volumeGroupId: t.v1 })).toEqual(refused);
    expect(await assignProduct(t.catalogId, rmActor, [p], { kind: "climate", climate: "hot" })).toEqual(refused);
    expect(await assignProduct(t.catalogId, rmActor, [p], { kind: "region", regionId: t.a })).toEqual({ status: "assigned", assigned: 1 });
    expect(await carriers(p)).toEqual(sorted(t.s1, t.s4));
  });
});

describe("un-assign with four kinds", { timeout: 60_000 }, () => {
  it("keeps a row another kind still covers: region, volume, climate and all", async () => {
    const t = await setup("gr-keep");
    const v1 = { kind: "volume", volumeGroupId: t.v1 } as const;
    // Covered by region A too (s1): s1 stays, s3 (volume only) goes.
    const byRegion = await t.product("Region and volume");
    await assignProduct(t.catalogId, t.actor, [byRegion], { kind: "region", regionId: t.a });
    await assignProduct(t.catalogId, t.actor, [byRegion], v1);
    expect(await unassignProduct(t.catalogId, t.actor, byRegion, v1)).toMatchObject({ status: "unassigned", removed: 1, stillCarried: 0 });
    expect(await carriers(byRegion)).toEqual(sorted(t.s1, t.s4));
    // Covered by climate temperate (s3): s3 stays, s1 goes.
    const byClimate = await t.product("Climate and volume");
    await assignProduct(t.catalogId, t.actor, [byClimate], { kind: "climate", climate: "temperate" });
    await assignProduct(t.catalogId, t.actor, [byClimate], v1);
    expect(await unassignProduct(t.catalogId, t.actor, byClimate, v1)).toMatchObject({ status: "unassigned", removed: 1 });
    expect(await carriers(byClimate)).toEqual([t.s3]);
    // Un-assigning the climate while volume covers s3 keeps s3; s1 (volume) was re-added, nothing is removed.
    await assignProduct(t.catalogId, t.actor, [byClimate], v1);
    expect(await unassignProduct(t.catalogId, t.actor, byClimate, { kind: "climate", climate: "temperate" })).toMatchObject({ status: "unassigned", removed: 0 });
    expect(await carriers(byClimate)).toEqual(sorted(t.s1, t.s3));
    // "All" covers every store: un-assigning a volume group removes nothing.
    const everyone = await t.product("Everyone");
    await assignProduct(t.catalogId, t.actor, [everyone], { kind: "all" });
    await assignProduct(t.catalogId, t.actor, [everyone], v1);
    expect(await unassignProduct(t.catalogId, t.actor, everyone, v1)).toMatchObject({ status: "unassigned", removed: 0 });
    expect(await carriers(everyone)).toHaveLength(5);
  });
});

describe("fanOutCovering", { timeout: 60_000 }, () => {
  it("adds the missing rows for a regrouped store, leaves existing rows alone, and removes nothing", async () => {
    const t = await setup("gr-fan");
    const byVolume = await t.product("By volume");
    const byClimate = await t.product("By cold");
    const byAll = await t.product("By all");
    const own = await t.product("Own choice");
    const extra = await t.product("Extra");
    await assignProduct(t.catalogId, t.actor, [byVolume], { kind: "volume", volumeGroupId: t.v2 });
    await assignProduct(t.catalogId, t.actor, [byClimate], { kind: "climate", climate: "cold" });
    await assignProduct(t.catalogId, t.actor, [byAll], { kind: "all" });
    await assignProduct(t.catalogId, t.actor, [own], { kind: "volume", volumeGroupId: t.v2 });
    // s5 already carries `extra` and `own` by its own choice.
    await db.insert(storeProducts).values([{ storeId: t.s5, catalogId: t.catalogId, productId: extra }, { storeId: t.s5, catalogId: t.catalogId, productId: own }]);
    expect(await carriers(byVolume)).toEqual([t.s2]);

    await t.setProfile(t.s5, { volumeGroupId: t.v2, climateOverride: "cold" });
    await db.execute(fanOutCovering([t.s5]));
    expect(await carriers(byVolume)).toEqual(sorted(t.s2, t.s5));
    expect(await carriers(byClimate)).toEqual(sorted(t.s2, t.s4, t.s5));
    expect(await carriers(extra)).toEqual([t.s5]);
    const [row] = await db.select({ by: storeProducts.carriedBy }).from(storeProducts).where(and(eq(storeProducts.storeId, t.s5), eq(storeProducts.productId, own)));
    expect(row.by).not.toBe("assignment");

    // Regrouping away removes nothing, and running it again changes nothing.
    await t.setProfile(t.s5, { volumeGroupId: null, climateOverride: null });
    await db.execute(fanOutCovering([t.s5]));
    expect(await carriers(byVolume)).toEqual(sorted(t.s2, t.s5));
    expect(await carriers(byAll)).toHaveLength(5);
    await db.execute(fanOutCovering([]));
  });
});
