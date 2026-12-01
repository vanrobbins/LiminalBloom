// 0.7.4 S3: volume group and climate writes against the dev database (spec 3.1, 4.3, 8 Groups). Every change logs its
// event; a regrouping only ever adds products (fan-out); deleting a group drops its assignments and nulls its stores,
// never a store_products row; nothing reaches into another company.

import { randomUUID } from "node:crypto";

import { asc, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { catalogAssignments, companyEvents, products, regions, storeProducts, storeProfiles, volumeGroups } from "@/db/schema";
import { assignProduct, type AssignActor } from "@/lib/catalog/assign";
import { dropPeople } from "@/lib/access/test-roles";
import { catalogOf, dropStores, seedStoreFixtures } from "@/lib/products/test-stores";

import { setRegionClimate, setStoreClimate } from "./climate-write";
import type { CompanyActor } from "./events";
import { listRegionClimates, listStoreGroups, listVolumeGroups } from "./groups-read";
import { dropCompanies, makeBareAccount, makeCompany, makeCompanyStore, makeRegion } from "./test-companies";
import { addVolumeGroup, deleteVolumeGroup, renameVolumeGroup, setStoreVolumeGroup, volumeGroupImpact } from "./volume-groups-write";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

const actor = (userId: string): CompanyActor => ({ userId, name: "Ana Owner" });
const events = async (companyId: string) => await db.select({ event: companyEvents.event, detail: companyEvents.detail }).from(companyEvents).where(eq(companyEvents.companyId, companyId)).orderBy(asc(companyEvents.createdAt), asc(companyEvents.id));
const carriers = async (productId: string) => (await db.select({ storeId: storeProducts.storeId }).from(storeProducts).where(eq(storeProducts.productId, productId))).map((r) => r.storeId).sort();

/** A company with North (no climate) and two stores in it, plus Low and High volume groups; a product maker on the first store's catalog. */
async function setup(label: string) {
  const owner = await makeBareAccount(`${label}-owner`);
  const company = await makeCompany(label, owner);
  const north = await makeRegion(company.id, "North");
  const [low, high] = (await db.insert(volumeGroups).values([{ companyId: company.id, name: "Low" }, { companyId: company.id, name: "High" }]).returning({ id: volumeGroups.id })).map((r) => r.id);
  const s1 = (await makeCompanyStore(company.id, north, `${label}-1`)).store;
  const s2 = (await makeCompanyStore(company.id, north, `${label}-2`)).store;
  const f = await seedStoreFixtures(s1);
  const catalogId = await catalogOf(s1);
  const assign: AssignActor = { userId: owner, companyId: company.id, scope: "all" };
  const product = async (name: string) => {
    const [row] = await db.insert(products).values({ catalogId, name, styleNumber: `T-${randomUUID().slice(0, 8)}`, categoryId: f.categoryId, color: "Black" }).returning({ id: products.id });
    return row.id;
  };
  return { owner, company, a: actor(owner), north, low: low!, high: high!, s1, s2, catalogId, assign, product };
}

describe("volume groups", { timeout: 60_000 }, () => {
  it("adds, renames pinned to the version, refuses a taken or empty name, caps at 12, and logs each", async () => {
    const c = await makeCompany("vg-crud");
    const a = actor(c.ownerId);
    expect(await addVolumeGroup(c.id, a, " Low ")).toEqual({ status: "added" });
    expect(await addVolumeGroup(c.id, a, "low")).toEqual({ status: "taken" });
    expect(await addVolumeGroup(c.id, a, "  ")).toEqual({ status: "invalid" });
    const [g] = await listVolumeGroups(c.id);
    expect(g).toMatchObject({ name: "Low", version: 1, stores: 0 });
    expect(await renameVolumeGroup(c.id, a, g.id, { name: "Low", version: 1 }, "Lowest")).toEqual({ status: "renamed" });
    expect(await renameVolumeGroup(c.id, a, g.id, { name: "Low", version: 1 }, "Other")).toEqual({ status: "stale" });
    expect(await renameVolumeGroup(c.id, a, g.id, { name: "Lowest", version: 2 }, "Lowest")).toEqual({ status: "unchanged" });
    for (let i = 2; i <= 12; i++) expect(await addVolumeGroup(c.id, a, `G${i}`)).toEqual({ status: "added" });
    expect(await addVolumeGroup(c.id, a, "One too many")).toEqual({ status: "full" });
    expect(await listVolumeGroups(c.id)).toHaveLength(12);
    const logged = await events(c.id);
    expect(logged[0]).toEqual({ event: "volume_group_added", detail: { name: "Low" } });
    expect(logged.find((e) => e.event === "volume_group_renamed")?.detail).toEqual({ from: "Low", to: "Lowest" });
    expect(logged).toHaveLength(13);
  });

  it("never passes 12 groups when adds race at the cap", async () => {
    const c = await makeCompany("vg-race");
    const a = actor(c.ownerId);
    for (let i = 1; i <= 10; i++) expect(await addVolumeGroup(c.id, a, `G${i}`)).toEqual({ status: "added" });
    const results = await Promise.all(["X1", "X2", "X3", "X4"].map((name) => addVolumeGroup(c.id, a, name)));
    expect(results.filter((r) => r.status === "added")).toHaveLength(2);
    expect(results.filter((r) => r.status === "full")).toHaveLength(2);
    expect(await listVolumeGroups(c.id)).toHaveLength(12);
  });

  it("cannot be renamed, deleted or assigned through another company's id", async () => {
    const a = await setup("vg-x-a");
    const b = await setup("vg-x-b");
    expect(await renameVolumeGroup(a.company.id, a.a, b.low, { name: "Low", version: 1 }, "Mine")).toEqual({ status: "stale" });
    expect(await deleteVolumeGroup(a.company.id, a.a, b.low)).toEqual({ status: "gone" });
    expect(await volumeGroupImpact(a.company.id, b.low)).toBeNull();
    expect(await setStoreVolumeGroup(a.company.id, a.a, a.s1, b.low)).toEqual({ status: "gone" });
    expect(await setStoreVolumeGroup(a.company.id, a.a, b.s1, a.low)).toEqual({ status: "gone" });
    expect(await listVolumeGroups(b.company.id)).toHaveLength(2);
    expect((await db.select({ g: storeProfiles.volumeGroupId }).from(storeProfiles).where(eq(storeProfiles.storeId, b.s1)))[0].g).toBeNull();
  });

  it("sets a store's group (or none) and carries what that group is assigned, once, and logs it", async () => {
    const t = await setup("vg-set");
    const high = await t.product("For High");
    await assignProduct(t.catalogId, t.assign, [high], { kind: "volume", volumeGroupId: t.high });
    expect(await carriers(high)).toEqual([]);
    expect(await setStoreVolumeGroup(t.company.id, t.a, t.s1, t.high)).toEqual({ status: "set" });
    expect(await carriers(high)).toEqual([t.s1]);
    expect(await setStoreVolumeGroup(t.company.id, t.a, t.s1, t.high)).toEqual({ status: "unchanged" });
    expect(await setStoreVolumeGroup(t.company.id, t.a, t.s1, null)).toEqual({ status: "set" });
    expect(await events(t.company.id)).toEqual([
      { event: "store_volume_set", detail: expect.objectContaining({ from: null, to: "High" }) },
      { event: "store_volume_set", detail: expect.objectContaining({ from: "High", to: null }) },
    ]);
  });

  it("regrouping only adds: a store moved out of High keeps the High-assigned product, and a move into Low gains Low's", async () => {
    const t = await setup("vg-add");
    const high = await t.product("For High");
    const low = await t.product("For Low");
    await assignProduct(t.catalogId, t.assign, [high], { kind: "volume", volumeGroupId: t.high });
    await assignProduct(t.catalogId, t.assign, [low], { kind: "volume", volumeGroupId: t.low });
    await setStoreVolumeGroup(t.company.id, t.a, t.s1, t.high);
    await setStoreVolumeGroup(t.company.id, t.a, t.s1, t.low);
    expect(await carriers(high)).toEqual([t.s1]);
    expect(await carriers(low)).toEqual([t.s1]);
  });

  it("deletes a group in one step: its assignments go, its stores lose it, store_products are untouched, the counts come back", async () => {
    const t = await setup("vg-del");
    const p1 = await t.product("P1");
    const p2 = await t.product("P2");
    const lowOnly = await t.product("Low only");
    await assignProduct(t.catalogId, t.assign, [p1, p2], { kind: "volume", volumeGroupId: t.high });
    await assignProduct(t.catalogId, t.assign, [lowOnly], { kind: "volume", volumeGroupId: t.low });
    await setStoreVolumeGroup(t.company.id, t.a, t.s1, t.high);
    await setStoreVolumeGroup(t.company.id, t.a, t.s2, t.high);
    expect(await volumeGroupImpact(t.company.id, t.high)).toEqual({ stores: 2, products: 2 });
    const ownRows = () => db.select().from(storeProducts).where(inArray(storeProducts.storeId, [t.s1, t.s2]));
    const before = await ownRows();
    expect(await deleteVolumeGroup(t.company.id, t.a, t.high)).toEqual({ status: "deleted", stores: 2, products: 2 });
    expect(await ownRows()).toHaveLength(before.length);
    expect(await carriers(p1)).toEqual([t.s1, t.s2].sort());
    expect(await db.select({ id: catalogAssignments.productId }).from(catalogAssignments).where(eq(catalogAssignments.groupId, t.high))).toEqual([]);
    expect(await db.select({ id: catalogAssignments.productId }).from(catalogAssignments).where(eq(catalogAssignments.groupId, t.low))).toHaveLength(1);
    expect((await db.select({ g: storeProfiles.volumeGroupId }).from(storeProfiles).where(eq(storeProfiles.companyId, t.company.id))).map((r) => r.g)).toEqual([null, null]);
    expect((await events(t.company.id)).find((e) => e.event === "volume_group_deleted")?.detail).toEqual({ name: "High", stores: 2, products: 2 });
    expect(await deleteVolumeGroup(t.company.id, t.a, t.high)).toEqual({ status: "gone" });
  });
});

describe("climates", { timeout: 60_000 }, () => {
  it("a region's climate fans out to its stores without an override only", async () => {
    const t = await setup("cl-region");
    const cold = await t.product("For cold");
    await assignProduct(t.catalogId, t.assign, [cold], { kind: "climate", climate: "cold" });
    expect(await setStoreClimate(t.company.id, t.a, t.s2, "hot")).toEqual({ status: "set" });
    expect(await setRegionClimate(t.company.id, t.a, t.north, "cold")).toEqual({ status: "set" });
    expect(await carriers(cold)).toEqual([t.s1]);
    expect(await setRegionClimate(t.company.id, t.a, t.north, "cold")).toEqual({ status: "unchanged" });
    const stores = await listStoreGroups(t.company.id);
    expect(stores.find((s) => s.storeId === t.s1)).toMatchObject({ climate: "cold", climateOverridden: false });
    expect(stores.find((s) => s.storeId === t.s2)).toMatchObject({ climate: "hot", climateOverridden: true });
    expect(await listRegionClimates(t.company.id)).toEqual([{ id: t.north, name: "North", climate: "cold" }]);
    // Clearing the region's climate keeps what the store carries.
    expect(await setRegionClimate(t.company.id, t.a, t.north, null)).toEqual({ status: "set" });
    expect(await carriers(cold)).toEqual([t.s1]);
    expect((await listStoreGroups(t.company.id)).find((s) => s.storeId === t.s1)?.climate).toBeNull();
  });

  it("a store's override, and Same as region (null), fan out for that store and log", async () => {
    const t = await setup("cl-store");
    const cold = await t.product("For cold");
    await assignProduct(t.catalogId, t.assign, [cold], { kind: "climate", climate: "cold" });
    expect(await setStoreClimate(t.company.id, t.a, t.s2, "cold")).toEqual({ status: "set" });
    expect(await carriers(cold)).toEqual([t.s2]);
    expect(await setStoreClimate(t.company.id, t.a, t.s2, "cold")).toEqual({ status: "unchanged" });
    expect(await setStoreClimate(t.company.id, t.a, t.s2, null)).toEqual({ status: "set" });
    expect(await carriers(cold)).toEqual([t.s2]);
    expect((await events(t.company.id)).map((e) => e.event)).toEqual(["store_climate_set", "store_climate_set"]);
    expect((await events(t.company.id))[0].detail).toMatchObject({ from: null, to: "cold" });
  });

  it("refuses another company's region or store", async () => {
    const a = await setup("cl-x-a");
    const b = await setup("cl-x-b");
    expect(await setRegionClimate(a.company.id, a.a, b.north, "hot")).toEqual({ status: "gone" });
    expect(await setStoreClimate(a.company.id, a.a, b.s1, "hot")).toEqual({ status: "gone" });
    expect((await db.select({ c: regions.climate }).from(regions).where(eq(regions.id, b.north)))[0].c).toBeNull();
    expect((await db.select({ c: storeProfiles.climateOverride }).from(storeProfiles).where(eq(storeProfiles.storeId, b.s1)))[0].c).toBeNull();
  });
});
