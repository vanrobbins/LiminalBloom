// 0.7.3 C4b: a company's assignments (spec §2.3b, §3, §8 Assignment). Assigning carries the product in the group's
// stores; a new or moved store picks up what its group was assigned; un-assign removes only unplaced rows no other
// assignment covers; a regional manager can assign to their own region only; deleting a region drops its assignments.

import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { catalogAssignments, productLocations, products, stockMovements, storeProducts } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { auth } from "@/lib/auth";
import { addCompanyStore, type AddStoreActor } from "@/lib/companies/store-add";
import { deleteRegion, moveStore } from "@/lib/companies/structure-write";
import { assignCompanyRole, dropCompanies, makeBareAccount, makeCompany, makeCompanyStore, makeRegion } from "@/lib/companies/test-companies";
import { catalogOf, dropStores, seedStoreFixtures } from "@/lib/products/test-stores";

import { submitStockLog } from "@/lib/stock/report";

import { assignProduct, assignmentsFor, assignRegionOnlyText, unassignProduct, type AssignActor } from "./assign";

const madeStores: string[] = [];

afterAll(async () => {
  if (madeStores.length) await db.delete(organization).where(inArray(organization.id, madeStores));
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

/** Company with regions A and B; stores 1 (A), 2 (B), 3 (none); store 1 has a table to place things on. */
async function setup(label: string) {
  const owner = await makeBareAccount(`${label}-owner`);
  const company = await makeCompany(label, owner);
  const a = await makeRegion(company.id, "Region A");
  const b = await makeRegion(company.id, "Region B");
  const s1 = (await makeCompanyStore(company.id, a, `${label}-1`)).store;
  const s2 = (await makeCompanyStore(company.id, b, `${label}-2`)).store;
  const s3 = (await makeCompanyStore(company.id, null, `${label}-3`)).store;
  const f = await seedStoreFixtures(s1);
  const catalogId = await catalogOf(s1);
  const actor: AssignActor = { userId: owner, companyId: company.id, scope: "all" };
  const product = async (name: string) => {
    const [row] = await db.insert(products).values({ catalogId, name, styleNumber: `T-${randomUUID().slice(0, 8)}`, categoryId: f.categoryId, color: "Black" }).returning({ id: products.id });
    return row.id;
  };
  return { owner, company, a, b, s1, s2, s3, f, catalogId, actor, product };
}

const carriers = async (productId: string) =>
  (await db.select({ storeId: storeProducts.storeId }).from(storeProducts).where(eq(storeProducts.productId, productId))).map((r) => r.storeId).sort();
const sorted = (...ids: string[]) => ids.sort();
const place = (store: string, faceId: string, productId: string) =>
  db.insert(productLocations).values({ storeId: store, productId, presentation: "folded", faceId, col: 4, row: 0, colSpan: 1, rowSpan: 1 });

describe("assign", { timeout: 60_000 }, () => {
  it("carries a region's product in that region's stores only, and 'all' in every store; re-assigning changes nothing", async () => {
    const t = await setup("as-fan");
    const p = await t.product("Tee A");
    expect(await assignProduct(t.catalogId, t.actor, [p], { kind: "region", regionId: t.a })).toEqual({ status: "assigned", assigned: 1 });
    expect(await carriers(p)).toEqual([t.s1]);
    expect(await assignProduct(t.catalogId, t.actor, [p], { kind: "region", regionId: t.a })).toEqual({ status: "assigned", assigned: 0 });
    expect(await carriers(p)).toEqual([t.s1]);

    const q = await t.product("Tee All");
    const r = await t.product("Tee All 2");
    expect(await assignProduct(t.catalogId, t.actor, [q, r, q], { kind: "all" })).toEqual({ status: "assigned", assigned: 2 });
    expect(await carriers(q)).toEqual(sorted(t.s1, t.s2, t.s3));
    expect(await carriers(r)).toEqual(sorted(t.s1, t.s2, t.s3));
    const rows = await assignmentsFor(t.catalogId, p);
    expect(rows).toMatchObject([{ kind: "region", regionId: t.a, regionName: "Region A" }]);
  });

  it("ignores a product of another catalog and refuses another company's region", async () => {
    const t = await setup("as-foreign");
    const other = await setup("as-foreign-2");
    const foreign = await other.product("Theirs");
    expect(await assignProduct(t.catalogId, t.actor, [foreign], { kind: "all" })).toEqual({ status: "assigned", assigned: 0 });
    expect(await carriers(foreign)).toEqual([]);
    expect(await assignProduct(t.catalogId, t.actor, [await t.product("X")], { kind: "region", regionId: other.a })).toEqual({ status: "invalid-region" });
  });

  it("gives a new store the 'all' and its region's products when it is added", async () => {
    const t = await setup("as-new");
    const pa = await t.product("A only");
    const pb = await t.product("B only");
    const pall = await t.product("Everyone");
    await assignProduct(t.catalogId, t.actor, [pa], { kind: "region", regionId: t.a });
    await assignProduct(t.catalogId, t.actor, [pb], { kind: "region", regionId: t.b });
    await assignProduct(t.catalogId, t.actor, [pall], { kind: "all" });
    const addActor: AddStoreActor = { userId: t.owner, name: "Ana", companyId: t.company.id };
    const out = await addCompanyStore({ name: "Fresh Store", timezone: "America/Chicago", regionId: t.a }, addActor, async (name, slug) => {
      const store = await auth.api.createOrganization({ body: { name, slug: `${slug}-${randomUUID().slice(0, 6)}`, userId: t.owner, keepCurrentActiveOrganization: true } });
      if (store) madeStores.push(store.id);
      return store;
    });
    if (out.status !== "added") throw new Error(`not added: ${out.status}`);
    const mine = (await db.select({ id: storeProducts.productId }).from(storeProducts).where(eq(storeProducts.storeId, out.storeId))).map((r) => r.id).sort();
    expect(mine).toEqual([pa, pall].sort());
  });

  it("gives a moved store the new region's products and keeps everything it carries", async () => {
    const t = await setup("as-move");
    const pa = await t.product("A only");
    const pb = await t.product("B only");
    await assignProduct(t.catalogId, t.actor, [pa], { kind: "region", regionId: t.a });
    await assignProduct(t.catalogId, t.actor, [pb], { kind: "region", regionId: t.b });
    expect(await moveStore(t.company.id, { userId: t.owner, name: "Ana" }, t.s2, t.a)).toEqual({ status: "moved" });
    expect(await carriers(pa)).toEqual(sorted(t.s1, t.s2));
    expect(await carriers(pb)).toEqual([t.s2]);
    // Moving to no region adds nothing and removes nothing.
    expect(await moveStore(t.company.id, { userId: t.owner, name: "Ana" }, t.s2, null)).toEqual({ status: "moved" });
    expect(await carriers(pa)).toEqual(sorted(t.s1, t.s2));
  });
});

describe("un-assign", { timeout: 60_000 }, () => {
  it("removes unplaced rows nothing else covers, keeps placed ones (reporting them) and covered ones, and leaves other regions alone", async () => {
    const t = await setup("un-rules");
    const s4 = (await makeCompanyStore(t.company.id, t.a, "un-rules-4")).store;
    const placed = await t.product("Placed");
    const plain = await t.product("Plain");
    const covered = await t.product("Covered");
    const own = await t.product("Own choice");
    const regionA = { kind: "region", regionId: t.a } as const;
    // Store 4 carries `own` by its own choice before it is assigned.
    await db.insert(storeProducts).values({ storeId: s4, catalogId: t.catalogId, productId: own });
    await assignProduct(t.catalogId, t.actor, [placed, plain, covered, own], regionA);
    await assignProduct(t.catalogId, t.actor, [covered], { kind: "all" });
    // Store 2 (region B) carries `plain` outside the group.
    await db.insert(storeProducts).values({ storeId: t.s2, catalogId: t.catalogId, productId: plain });
    await place(t.s1, t.f.faceId, placed);

    const out = await unassignProduct(t.catalogId, t.actor, placed, regionA);
    expect(out).toEqual({ status: "unassigned", removed: 1, stillCarried: 1, message: "Still carried in 1 store where it's placed or has stock." });
    expect(await carriers(placed)).toEqual([t.s1]);

    expect(await unassignProduct(t.catalogId, t.actor, plain, regionA)).toMatchObject({ status: "unassigned", removed: 2, stillCarried: 0, message: null });
    expect(await carriers(plain)).toEqual([t.s2]);

    expect(await unassignProduct(t.catalogId, t.actor, covered, regionA)).toMatchObject({ removed: 0, stillCarried: 0 });
    expect(await carriers(covered)).toEqual(sorted(t.s1, t.s2, t.s3, s4));
    expect((await assignmentsFor(t.catalogId, covered)).map((r) => r.kind)).toEqual(["all"]);

    // A store's own Carry survives; only the row the assignment put there goes.
    expect(await unassignProduct(t.catalogId, t.actor, own, regionA)).toMatchObject({ removed: 1, stillCarried: 0 });
    expect(await carriers(own)).toEqual([s4]);
  });
});

describe("un-assign with stock", { timeout: 60_000 }, () => {
  it("keeps a store's row that holds a logged stock number (with its history), reports it, and removes the empty ones", async () => {
    const t = await setup("un-stock");
    const p = await t.product("Stocked");
    await assignProduct(t.catalogId, t.actor, [p], { kind: "all" });
    const log = { week: "2026-11-09", fileName: "log.csv", columns: { product: "Style", onHand: "On hand", sold: "Sold" }, skipped: 0, lines: [{ productId: p, sizeId: null, onHand: 7, sold: null }] };
    expect(await submitStockLog(t.s1, { userId: t.owner, name: "Ana" }, log)).toMatchObject({ status: "saved" });

    const out = await unassignProduct(t.catalogId, t.actor, p, { kind: "all" });
    expect(out).toEqual({ status: "unassigned", removed: 2, stillCarried: 1, message: "Still carried in 1 store where it's placed or has stock." });
    expect(await carriers(p)).toEqual([t.s1]);
    expect((await db.select({ q: storeProducts.quantity }).from(storeProducts).where(eq(storeProducts.productId, p)))[0].q).toBe(7);
    expect(await db.select({ d: stockMovements.delta }).from(stockMovements).where(eq(stockMovements.storeId, t.s1))).toEqual([{ d: 7 }]);
  });
});

describe("region scope", { timeout: 60_000 }, () => {
  it("lets a regional manager assign and un-assign in their own region only", async () => {
    const t = await setup("rs-rm");
    const rm = await makeBareAccount("rs-rm-mgr");
    await assignCompanyRole(t.company.id, rm, "regional_manager", t.a);
    const actor: AssignActor = { userId: rm, companyId: t.company.id, scope: "region" };
    const p = await t.product("Scoped");

    expect(await assignProduct(t.catalogId, actor, [p], { kind: "all" })).toEqual({ status: "refused", message: assignRegionOnlyText });
    expect(await assignProduct(t.catalogId, actor, [p], { kind: "region", regionId: t.b })).toEqual({ status: "refused", message: assignRegionOnlyText });
    expect(await carriers(p)).toEqual([]);
    expect(await assignProduct(t.catalogId, actor, [p], { kind: "region", regionId: t.a })).toEqual({ status: "assigned", assigned: 1 });
    expect(await carriers(p)).toEqual([t.s1]);

    await assignProduct(t.catalogId, t.actor, [p], { kind: "region", regionId: t.b });
    expect(await unassignProduct(t.catalogId, actor, p, { kind: "region", regionId: t.b })).toEqual({ status: "refused", message: assignRegionOnlyText });
    expect(await carriers(p)).toEqual(sorted(t.s1, t.s2));
  });

  it("refuses a region-scoped actor who holds no regional-manager region", async () => {
    const t = await setup("rs-none");
    const nobody = await makeBareAccount("rs-none-x");
    const out = await assignProduct(t.catalogId, { userId: nobody, companyId: t.company.id, scope: "region" }, [await t.product("Z")], { kind: "region", regionId: t.a });
    expect(out).toMatchObject({ status: "refused" });
  });
});

describe("deleteRegion", { timeout: 60_000 }, () => {
  it("drops the region's assignments and leaves the others", async () => {
    const t = await setup("dr");
    const c = await makeRegion(t.company.id, "Region C");
    const p = await t.product("Region C only");
    await assignProduct(t.catalogId, t.actor, [p], { kind: "region", regionId: c });
    await assignProduct(t.catalogId, t.actor, [p], { kind: "region", regionId: t.a });
    expect(await deleteRegion(t.company.id, { userId: t.owner, name: "Ana" }, c)).toEqual({ status: "deleted" });
    const left = await db.select({ groupId: catalogAssignments.groupId }).from(catalogAssignments).where(eq(catalogAssignments.productId, p));
    expect(left).toEqual([{ groupId: t.a }]);
    // A region that still has a store is refused and keeps its assignments.
    expect(await deleteRegion(t.company.id, { userId: t.owner, name: "Ana" }, t.a)).toEqual({ status: "used" });
    expect(await db.select().from(catalogAssignments).where(eq(catalogAssignments.productId, p))).toHaveLength(1);
  });
});

describe("assignActorFor (0.7.3 C5)", () => {
  const company = (role: string, switches: string[]) => ({ id: "c1", role, switches });
  it("is 'all' for an all-company role, 'region' for a regional manager, null without the switch", async () => {
    const { assignActorFor } = await import("./assign");
    expect(assignActorFor("u", company("corporate_admin", ["company.assign"]))).toEqual({ userId: "u", companyId: "c1", scope: "all" });
    expect(assignActorFor("u", company("owner", ["company.assign"]))?.scope).toBe("all");
    expect(assignActorFor("u", company("regional_manager", ["company.assign"]))?.scope).toBe("region");
    expect(assignActorFor("u", company("corporate_admin", []))).toBeNull();
  });
});
